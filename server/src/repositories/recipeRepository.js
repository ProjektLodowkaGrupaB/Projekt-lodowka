const pool = require('../config/database');

const { withTransaction } = pool;

const RECIPE_COLUMNS = `id, nazwa, czas, trudnosc, kalorycznosc, porcja, sprzet,
    sprzet_alternatywny, opis, ulubione, diety, alergeny, kuchnia`;

const normalizeList = (values) => (
    Array.isArray(values)
        ? values.map((v) => String(v).trim().toLowerCase()).filter(Boolean)
        : []
);

const attachIngredients = async (recipes, db) => {
    if (recipes.length === 0) return [];

    const result = await db.query(
        `SELECT ps.przepis_id, ps.skladnik_id, s.nazwa, ps.qty, ps.unit_meas
         FROM przepis_skladniki ps
         JOIN skladniki s ON s.id = ps.skladnik_id
         WHERE ps.przepis_id = ANY($1::int[])
         ORDER BY ps.id`,
        [recipes.map((recipe) => recipe.id)]
    );

    return recipes.map((recipe) => ({
        ...recipe,
        skladniki: result.rows
            .filter((row) => row.przepis_id === recipe.id)
            .map(({ skladnik_id, nazwa, qty, unit_meas }) => ({ skladnik_id, nazwa, qty, unit_meas }))
    }));
};

const getAll = async (filters = {}) => {
    const {
        tylkoUlubione = false,
        maxCzas = null,
        maxKalorie = null,
        szukaj = ''
    } = filters;

    const diety = normalizeList(filters.diety);
    const kuchnie = normalizeList(filters.kuchnie);
    const wykluczAlergeny = normalizeList(filters.wykluczAlergeny);
    const trudnosc = normalizeList(filters.trudnosc);

    const conditions = [];
    const params = [];

    const addParam = (value) => {
        params.push(value);
        return `$${params.length}`;
    };

    if (tylkoUlubione) {
        conditions.push('ulubione = true');
    }

    // Diety: przepis musi spełniać WSZYSTKIE zaznaczone (Wegetariańskie, Wegańskie, Bez glutenu, Bez laktozy)
    if (diety.length > 0) {
        const p = addParam(diety);
        conditions.push(`
            NOT EXISTS (
                SELECT 1
                FROM unnest(${p}::text[]) AS req(d)
                WHERE NOT EXISTS (
                    SELECT 1
                    FROM jsonb_array_elements_text(COALESCE(diety, '[]'::jsonb)) AS elem(val)
                    WHERE lower(elem.val) = req.d
                )
            )
        `);
    }

    // Kuchnie: przepis pasuje, jeśli należy do KTÓREJKOLWIEK z zaznaczonych kuchni
    if (kuchnie.length > 0) {
        const p = addParam(kuchnie);
        conditions.push(`
            regexp_replace(lower(COALESCE(kuchnia, '')), '^kuchnia\\s+', '') = ANY(${p}::text[])
        `);
    }

    if (wykluczAlergeny.length > 0) {
        const p = addParam(wykluczAlergeny);
        conditions.push(`
            NOT EXISTS (
                SELECT 1
                FROM jsonb_array_elements_text(COALESCE(alergeny, '[]'::jsonb)) AS elem(val)
                WHERE lower(elem.val) = ANY(${p}::text[])
            )
        `);
    }

    if (trudnosc.length > 0) {
        const p = addParam(trudnosc);
        conditions.push(`lower(trudnosc::text) = ANY(${p}::text[])`);
    }

    if (maxCzas !== null) {
        const p = addParam(maxCzas);
        conditions.push(`czas <= ${p}`);
    }

    if (maxKalorie !== null) {
        const p = addParam(maxKalorie);
        conditions.push(`kalorycznosc <= ${p}`);
    }

    if (szukaj) {
        const p = addParam(`%${szukaj}%`);
        conditions.push(`(
            nazwa ILIKE ${p}
            OR EXISTS (
                SELECT 1
                FROM przepis_skladniki ps
                JOIN skladniki s ON s.id = ps.skladnik_id
                WHERE ps.przepis_id = przepisy.id
                  AND s.nazwa ILIKE ${p}
            )
        )`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const result = await pool.query(
        `SELECT ${RECIPE_COLUMNS} FROM przepisy ${whereClause} ORDER BY nazwa, id`,
        params
    );

    return attachIngredients(result.rows, pool);
};

const getById = async (id, db = pool) => {
    const result = await db.query(`SELECT ${RECIPE_COLUMNS} FROM przepisy WHERE id = $1`, [id]);
    const [recipe] = await attachIngredients(result.rows, db);
    return recipe || null;
};

const getPantryStock = async (db = pool) => {
    const result = await db.query(
        'SELECT id, skladnik_id, qty, unit_meas, expire_date FROM spizarnia'
    );

    return result.rows;
};

const recipeValues = (data) => [
    data.nazwa,
    data.czas,
    data.trudnosc,
    data.kalorycznosc,
    data.porcja,
    data.sprzet,
    data.sprzet_alternatywny,
    data.opis,
    JSON.stringify(data.diety ?? []),
    JSON.stringify(data.alergeny ?? []),
    data.kuchnia ?? null
];

const insertIngredients = async (client, przepisId, skladniki) => {
    for (const skladnik of skladniki) {
        await client.query(
            `INSERT INTO przepis_skladniki (przepis_id, skladnik_id, qty, unit_meas)
             VALUES ($1, $2, $3, $4)`,
            [przepisId, skladnik.skladnik_id, skladnik.qty, skladnik.unit_meas]
        );
    }
};

const create = (data) => withTransaction(async (client) => {
    const result = await client.query(
        `INSERT INTO przepisy
            (nazwa, czas, trudnosc, kalorycznosc, porcja, sprzet,
             sprzet_alternatywny, opis, diety, alergeny, kuchnia)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11)
         RETURNING id`,
        recipeValues(data)
    );

    const { id } = result.rows[0];
    await insertIngredients(client, id, data.skladniki);

    return getById(id, client);
});

const update = (id, data) => withTransaction(async (client) => {
    const result = await client.query(
        `UPDATE przepisy
         SET nazwa = $1, czas = $2, trudnosc = $3, kalorycznosc = $4, porcja = $5,
             sprzet = $6, sprzet_alternatywny = $7, opis = $8,
             diety = $9::jsonb, alergeny = $10::jsonb, kuchnia = $11
         WHERE id = $12`,
        [...recipeValues(data), id]
    );

    if (result.rowCount === 0) return null;

    await client.query('DELETE FROM przepis_skladniki WHERE przepis_id = $1', [id]);
    await insertIngredients(client, id, data.skladniki);

    return getById(id, client);
});

const remove = async (id) => {
    const result = await pool.query('DELETE FROM przepisy WHERE id = $1', [id]);
    return result.rowCount > 0;
};

const setFavorite = async (id, ulubione) => {
    const result = await pool.query(
        'UPDATE przepisy SET ulubione = $1 WHERE id = $2 RETURNING id',
        [ulubione, id]
    );

    return result.rowCount > 0;
};

const cook = (id, planConsumption) => withTransaction(async (client) => {
    const recipe = await getById(id, client);

    if (!recipe) return null;

    const stock = await client.query(
        `SELECT id, skladnik_id, qty, unit_meas, expire_date
         FROM spizarnia
         WHERE skladnik_id = ANY($1::int[])
         FOR UPDATE`,
        [recipe.skladniki.map((skladnik) => skladnik.skladnik_id)]
    );

    const plan = planConsumption(recipe, stock.rows);

    for (const { id: productId, qty, unit_meas: unit } of plan.aktualizacje) {
        await client.query(
            'UPDATE spizarnia SET qty = $1, unit_meas = $2 WHERE id = $3',
            [qty, unit, productId]
        );
    }

    if (plan.usuniete.length > 0) {
        await client.query('DELETE FROM spizarnia WHERE id = ANY($1::int[])', [plan.usuniete]);
    }

    return plan;
});

module.exports = {
    getAll,
    getById,
    getPantryStock,
    create,
    update,
    remove,
    setFavorite,
    cook
};