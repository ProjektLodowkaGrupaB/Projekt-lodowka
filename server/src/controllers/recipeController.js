const recipeService = require('../services/recipeService');
const { parseId } = require('../utils/http');

const parseList = (value) => {
    if (!value) return [];
    const items = Array.isArray(value) ? value : String(value).split(',');
    return items
        .map((item) => String(item).trim().toLowerCase())
        .filter(Boolean);
};

const parseCuisines = (value) => (
    parseList(value).map((item) => item.replace(/^kuchnia\s+/, ''))
);

const parsePositiveNumber = (value) => {
    if (value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

const parseRecipeFilters = (query) => ({
    tylkoUlubione: query.ulubione === 'true',
    diety: parseList(query.diety),
    kuchnie: parseCuisines(query.kuchnia ?? query.kuchnie),
    wykluczAlergeny: parseList(query.wykluczAlergeny ?? query.alergeny),
    trudnosc: parseList(query.trudnosc),
    maxCzas: parsePositiveNumber(query.maxCzas),
    maxKalorie: parsePositiveNumber(query.maxKalorie),
    szukaj: typeof query.szukaj === 'string' ? query.szukaj.trim() : ''
});

const getAll = async (req, res) => {
    res.status(200).json(await recipeService.getAll(parseRecipeFilters(req.query)));
};

const getMatching = async (req, res) => {
    res.status(200).json(await recipeService.getMatching(parseRecipeFilters(req.query)));
};

const getById = async (req, res) => {
    res.status(200).json(await recipeService.getById(parseId(req.params.id)));
};

const create = async (req, res) => {
    const recipe = await recipeService.create(req.body);

    res.status(201).json({
        message: 'Przepis został dodany pomyślnie.',
        przepis_id: recipe.id,
        przepis: recipe
    });
};

const update = async (req, res) => {
    res.status(200).json(await recipeService.update(parseId(req.params.id), req.body));
};

const remove = async (req, res) => {
    await recipeService.remove(parseId(req.params.id));
    res.status(204).end();
};

const setFavorite = async (req, res) => {
    res.status(200).json(await recipeService.setFavorite(parseId(req.params.id), req.body));
};

const cook = async (req, res) => {
    res.status(200).json(await recipeService.cook(parseId(req.params.id), req.body));
};

module.exports = { getAll, getMatching, getById, create, update, remove, setFavorite, cook };