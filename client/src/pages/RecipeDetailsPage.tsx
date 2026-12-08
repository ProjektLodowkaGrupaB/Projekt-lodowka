import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  Users,
  Utensils,
  Wrench
} from 'lucide-react';
import { apiFetch } from '../api';
import { toPrzepis, type Przepis, type PrzepisApi } from '../model';

export default function RecipeDetailsPage() {
  const { id } = useParams();
  const [recipe, setRecipe] = useState<Przepis | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const loadRecipe = async () => {
      setIsLoading(true);
      setRecipe(null);
      setErrorMessage(null);

      try {
        if (!id) throw new Error('Nie podano identyfikatora przepisu.');
        const data = await apiFetch<PrzepisApi>(`/przepisy/${id}`);
        if (!cancelled) setRecipe(toPrzepis(data));
      } catch (error: unknown) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Nie udało się pobrać przepisu.'
          );
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadRecipe();
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <main className="p-8 space-y-6">
      <Link
        to="/przepisy"
        className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
      >
        <ArrowLeft className="h-4 w-4" />
        Wróć do przepisów
      </Link>

      {isLoading ? (
        <p className="py-16 text-center text-sm text-slate-500">Wczytywanie przepisu…</p>
      ) : errorMessage ? (
        <div role="alert" className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6">
          <h1 className="text-lg font-semibold text-rose-300">Nie można wyświetlić przepisu</h1>
          <p className="mt-2 text-sm text-rose-200/80">{errorMessage}</p>
        </div>
      ) : recipe ? (
        <>
          <header className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-start gap-3">
              <Utensils className="mt-1 h-6 w-6 shrink-0 text-emerald-400" />
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">{recipe.nazwa}</h1>
                {recipe.opis_krotki && (
                  <p className="mt-2 max-w-3xl text-sm text-slate-400">{recipe.opis_krotki}</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 border-t border-slate-800 pt-4 text-sm text-slate-300">
              <span className="inline-flex items-center gap-2">
                <Clock className="h-4 w-4 text-sky-400" />
                {recipe.czas} min
              </span>
              <span className="inline-flex items-center gap-2">
                <Users className="h-4 w-4 text-purple-400" />
                {recipe.porcja} porcje
              </span>
              <span className="inline-flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-400" />
                {recipe.kalorycznosc ? `${recipe.kalorycznosc} kcal / porcję` : 'Brak danych kcal'}
              </span>
              {recipe.trudnosc && <span>Trudność: {recipe.trudnosc}</span>}
            </div>

            {(recipe.diety.length > 0 || recipe.alergeny.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {recipe.diety.map((diet) => (
                  <span key={diet} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300">
                    {diet}
                  </span>
                ))}
                {recipe.alergeny.map((allergen) => (
                  <span key={allergen} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300">
                    Alergen: {allergen}
                  </span>
                ))}
              </div>
            )}
          </header>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                Składniki ({recipe.porcja} porcji)
              </h2>
              <ul className="space-y-2">
                {recipe.skladniki.map((ingredient) => (
                  <li
                    key={ingredient.skladnik_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3 text-sm"
                  >
                    <span className="text-slate-200">{ingredient.nazwa}</span>
                    <span className="shrink-0 font-semibold text-emerald-400">
                      {ingredient.qty} {ingredient.unit_meas}
                    </span>
                    {ingredient.w_spizarni !== undefined && (
                      ingredient.w_spizarni ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Jest w spiżarni" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" aria-label="Brakuje w spiżarni" />
                      )
                    )}
                  </li>
                ))}
              </ul>

              {recipe.sprzet_nazwy.length > 0 && (
                <div className="border-t border-slate-800 pt-4">
                  <h3 className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-400">
                    <Wrench className="h-4 w-4 text-purple-400" />
                    Wymagane wyposażenie
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    {recipe.sprzet_nazwy.map((equipment) => (
                      <span key={equipment} className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300">
                        {equipment}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                Przygotowanie
              </h2>
              {recipe.kroki.length > 0 ? (
                <ol className="space-y-3">
                  {recipe.kroki.map((step, index) => (
                    <li key={`${index}-${step}`} className="flex gap-3 rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-sm text-slate-300">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-400">
                        {index + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-slate-500">Brak instrukcji przygotowania.</p>
              )}
            </section>
          </div>
        </>
      ) : null}
    </main>
  );
}
