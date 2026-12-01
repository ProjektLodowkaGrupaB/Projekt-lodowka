import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams } from 'react-router-dom';
import {
  Utensils,
  Plus,
  Search,
  Filter,
  Globe,
  Clock,
  Flame,
  Users,
  Heart,
  CheckCircle2,
  AlertTriangle,
  Wrench,
  Edit2,
  Trash2,
  X,
  RefreshCw,
  WifiOff,
  ChefHat,
  Minus,
  RotateCcw
} from 'lucide-react';

// ==========================================
// KONFIGURACJA WARSTWY KOMUNIKACJI HTTP/JSON
// ==========================================
import { apiFetch, ApiError } from '../api';
import RecipeFormModal from '../components/RecipeFormModal';
import { AVAILABLE_ALLERGENS, AVAILABLE_CUISINES, AVAILABLE_DIETS } from '../constants';
import { toPrzepis, type Przepis as Recipe, type PrzepisApi } from '../model';

// Gluten i Laktoza są obsługiwane przez przyciski „Bez glutenu” i „Bez laktozy” w dietach
const FILTER_ALLERGENS = AVAILABLE_ALLERGENS.filter(
  (allergen) => allergen !== 'Gluten' && allergen !== 'Laktoza'
);

export default function RecipesPage() {
  // Stany danych pobieranych z bazy danych (PostgreSQL)
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Stany wyszukiwania i filtrowania przepisów
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [matchFilter, setMatchFilter] = useState<'all' | '100' | '75'>('all');
  const [selectedDiets, setSelectedDiets] = useState<string[]>([]);
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([]);
  const [excludedAllergens, setExcludedAllergens] = useState<string[]>([]);
  const [onlyReadyEquipment, setOnlyReadyEquipment] = useState<boolean>(false);

  // Stany szczegółowego podglądu przepisu i skalowania porcji
  const [activeRecipe, setActiveRecipe] = useState<Recipe | null>(null);
  const [scaledServings, setScaledServings] = useState<number>(2);
  const [isCooking, setIsCooking] = useState<boolean>(false);

  // Stany formularza dodawania / edycji przepisu (komponent RecipeFormModal)
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formInitial, setFormInitial] = useState<Recipe | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Powiązanie „Bez glutenu” / „Bez laktozy” z wykluczaniem odpowiednich alergenów
  const effectiveExcludedAllergens = useMemo(() => {
    return Array.from(
      new Set([
        ...excludedAllergens,
        ...(selectedDiets.includes('Bez glutenu') ? ['Gluten'] : []),
        ...(selectedDiets.includes('Bez laktozy') ? ['Laktoza'] : [])
      ])
    );
  }, [excludedAllergens, selectedDiets]);

  // Pobieranie przepisów z backendu Node.js z aktywnymi filtrami preferencji
  const loadRecipes = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const params = new URLSearchParams();
      if (selectedDiets.length > 0) {
        params.set('diety', selectedDiets.join(','));
      }
      if (selectedCuisines.length > 0) {
        params.set('kuchnia', selectedCuisines.join(','));
      }
      if (effectiveExcludedAllergens.length > 0) {
        params.set('wykluczAlergeny', effectiveExcludedAllergens.join(','));
      }

      const query = params.toString();
      const data = await apiFetch<PrzepisApi[]>(query ? `/przepisy?${query}` : '/przepisy');
      setRecipes(data.map(toPrzepis));
      setDbConnected(true);
    } catch (err: unknown) {
      setDbConnected(false);
      setRecipes([]);
      setErrorMessage(
        err instanceof Error ? err.message : 'Brak połączenia z serwerem REST API.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [selectedDiets, selectedCuisines, effectiveExcludedAllergens]);

  useEffect(() => {
    loadRecipes();
  }, [loadRecipes]);

  // Obsługa parametru URL ?akcja=nowy jednorazowo przy wejściu na stronę
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('akcja') === 'nowy') {
      setFormInitial(null);
      setIsFormOpen(true);
    }
  }, []);

  // Adres /przepisy/:id otwiera szczegóły przepisu raz, po wczytaniu listy
  const { id: routeRecipeId } = useParams();
  const openedRouteId = useRef<string | null>(null);

  useEffect(() => {
    if (!routeRecipeId || openedRouteId.current === routeRecipeId) return;

    const recipe = recipes.find((item) => String(item.id) === routeRecipeId);
    if (recipe) {
      openedRouteId.current = routeRecipeId;
      setActiveRecipe(recipe);
      setScaledServings(recipe.porcja || 2);
    }
  }, [routeRecipeId, recipes]);

  // Komunikat o powodzeniu znika po kilku sekundach
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // Otwieranie szczegółów przepisu z inicjalizacją domyślnej liczby porcji
  const openRecipeDetails = (recipe: Recipe) => {
    setActiveRecipe(recipe);
    setScaledServings(recipe.porcja || 2);
  };

  // Przełączanie ulubionego przepisu w bazie danych
  const handleToggleFavorite = async (recipe: Recipe, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await apiFetch(`/przepisy/${recipe.id}/ulubione`, {
        method: 'PATCH',
        body: JSON.stringify({ ulubione: !recipe.ulubione })
      });

      setRecipes((prev) =>
        prev.map((r) => (r.id === recipe.id ? { ...r, ulubione: !r.ulubione } : r))
      );
      if (activeRecipe && activeRecipe.id === recipe.id) {
        setActiveRecipe({ ...activeRecipe, ulubione: !activeRecipe.ulubione });
      }
    } catch {
      alert('Nie udało się zaktualizować listy ulubionych (sprawdź połączenie z API).');
    }
  };

  // Automatyczne usuwanie składników ze spiżarni po wykonaniu przepisu
  const handleCookRecipe = async () => {
    if (!activeRecipe) return;
    if (
      !window.confirm(
        `Odjąć ze spiżarni składniki na ${scaledServings} porcji przepisu „${activeRecipe.nazwa}”?`
      )
    ) {
      return;
    }

    setIsCooking(true);

    try {
      await apiFetch(`/przepisy/${activeRecipe.id}/ugotuj`, {
        method: 'POST',
        body: JSON.stringify({ porcje: scaledServings })
      });

      setNotice('Przepis wykonany! Zużyte składniki zostały odjęte ze spiżarni.');
      setActiveRecipe(null);
      await loadRecipes();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Nie udało się odjąć składników ze spiżarni.');
    } finally {
      setIsCooking(false);
    }
  };

  // Usuwanie przepisu z bazy danych
  const handleDeleteRecipe = async (id: number | string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Czy na pewno chcesz usunąć ten przepis z bazy danych?')) return;

    try {
      await apiFetch(`/przepisy/${id}`, { method: 'DELETE' });

      setRecipes((prev) => prev.filter((r) => r.id !== id));
      if (activeRecipe?.id === id) setActiveRecipe(null);
    } catch {
      alert('Nie udało się usunąć przepisu z bazy danych.');
    }
  };

  // Otwieranie formularza dodawania / edycji przepisu
  const openFormModal = (recipe?: Recipe, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFormInitial(recipe ?? null);
    setIsFormOpen(true);
  };

  // Pomocnicza funkcja przełączania filtrów
  const toggleArrayItem = (
    list: string[],
    item: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    if (list.includes(item)) {
      setter(list.filter((i) => i !== item));
    } else {
      setter([...list, item]);
    }
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setMatchFilter('all');
    setSelectedDiets([]);
    setSelectedCuisines([]);
    setExcludedAllergens([]);
    setOnlyReadyEquipment(false);
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    matchFilter !== 'all' ||
    selectedDiets.length > 0 ||
    selectedCuisines.length > 0 ||
    excludedAllergens.length > 0 ||
    onlyReadyEquipment;

  // Lokalne zawężanie wyników (szukajka, pokrycie spiżarni, sprzęt + zabezpieczenie po stronie UI)
  const filteredRecipes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return recipes.filter((recipe) => {
      if (query) {
        const inTitle = recipe.nazwa.toLowerCase().includes(query);
        const inIngredients = (recipe.skladniki || []).some((s) =>
          s.nazwa.toLowerCase().includes(query)
        );
        if (!inTitle && !inIngredients) return false;
      }

      const missing = recipe.procent_brakow ?? 0;
      if (matchFilter === '100' && missing !== 0) return false;
      if (matchFilter === '75' && (missing === 0 || missing > 25)) return false;

      if (onlyReadyEquipment && recipe.sprzet_gotowy === false) {
        return false;
      }

      if (selectedDiets.length > 0) {
        const tags = (recipe.diety || []).map((t) => t.toLowerCase());
        const hasAllSelectedDiets = selectedDiets.every((d) =>
          tags.includes(d.toLowerCase())
        );
        if (!hasAllSelectedDiets) return false;
      }

      if (selectedCuisines.length > 0) {
        const recipeCuisine = (recipe.kuchnia || '')
          .trim()
          .toLowerCase()
          .replace(/^kuchnia\s+/, '');
        const matchesCuisine = selectedCuisines.some(
          (c) => c.toLowerCase() === recipeCuisine
        );
        if (!matchesCuisine) return false;
      }

      if (effectiveExcludedAllergens.length > 0) {
        const recipeAllergens = (recipe.alergeny || []).map((a) => a.toLowerCase());
        const containsForbiddenAllergen = effectiveExcludedAllergens.some((a) =>
          recipeAllergens.includes(a.toLowerCase())
        );
        if (containsForbiddenAllergen) return false;
      }

      return true;
    });
  }, [
    recipes,
    searchQuery,
    matchFilter,
    onlyReadyEquipment,
    selectedDiets,
    selectedCuisines,
    effectiveExcludedAllergens
  ]);

  return (
    <main className="p-8 space-y-8">
      {/* Nagłówek podstrony przepisów */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
            <Utensils className="w-6 h-6 text-emerald-400" />
            Przepisy kulinarne
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Wyszukuj potrawy dopasowane do Twojej spiżarni i wyposażenia, filtruj diety, kuchnie świata oraz skaluj porcje.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={loadRecipes}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800 text-sm font-medium transition disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            Odśwież
          </button>
          <button
            onClick={() => openFormModal()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
          >
            <Plus className="w-4 h-4" />
            Dodaj przepis
          </button>
        </div>
      </header>

      {notice && (
        <div
          role="status"
          className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-sm text-emerald-300 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          {notice}
        </div>
      )}

      {/* Komunikat o braku połączenia z backendem REST API */}
      {!dbConnected && errorMessage && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <WifiOff className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-semibold text-amber-300">
                Brak połączenia z bazą przepisów
              </h3>
              <p className="text-xs text-amber-200/80 mt-0.5">{errorMessage}</p>
            </div>
          </div>
          <button
            onClick={loadRecipes}
            className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 text-xs font-medium transition shrink-0"
          >
            Spróbuj ponownie
          </button>
        </div>
      )}

      {/* Panel wyszukiwania i zaawansowanych filtrów */}
      <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Wyszukiwarka tekstowa */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj przepisu po nazwie lub składniku..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Filtr pokrycia składników ze spiżarni */}
          <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800 text-xs shrink-0">
            <button
              type="button"
              onClick={() => setMatchFilter('all')}
              className={`px-3.5 py-2 rounded-lg font-medium transition ${
                matchFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Wszystkie
            </button>
            <button
              type="button"
              onClick={() => setMatchFilter('100')}
              className={`px-3.5 py-2 rounded-lg font-medium transition ${
                matchFilter === '100'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Posiadam 100% składników
            </button>
            <button
              type="button"
              onClick={() => setMatchFilter('75')}
              className={`px-3.5 py-2 rounded-lg font-medium transition ${
                matchFilter === '75'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Braki ≤ 25%
            </button>
          </div>

          {/* Filtr sprawnego sprzętu kuchennego */}
          <label className="inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={onlyReadyEquipment}
              onChange={(e) => setOnlyReadyEquipment(e.target.checked)}
              className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
            />
            <Wrench className="w-3.5 h-3.5 text-purple-400" />
            Tylko ze sprawnym sprzętem
          </label>
        </div>

        {/* Filtry dietetyczne oraz wykluczanie pozostałych alergenów */}
        <div className="pt-4 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-emerald-400" />
              Preferencje dietetyczne:
            </span>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_DIETS.map((diet) => {
                const active = selectedDiets.includes(diet);
                return (
                  <button
                    type="button"
                    key={diet}
                    onClick={() => toggleArrayItem(selectedDiets, diet, setSelectedDiets)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {diet}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                Wyklucz inne alergeny:
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-xs text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  Wyczyść filtry
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {FILTER_ALLERGENS.map((allergen) => {
                const excluded = excludedAllergens.includes(allergen);
                return (
                  <button
                    type="button"
                    key={allergen}
                    onClick={() =>
                      toggleArrayItem(excludedAllergens, allergen, setExcludedAllergens)
                    }
                    className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                      excluded
                        ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 line-through'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {allergen}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Filtr kuchni świata */}
        <div className="pt-4 border-t border-slate-800/80 space-y-2">
          <span className="text-xs font-medium text-slate-400 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            Kuchnia świata:
          </span>
          <div className="flex flex-wrap gap-2">
            {AVAILABLE_CUISINES.map((cuisine) => {
              const active = selectedCuisines.includes(cuisine);
              return (
                <button
                  type="button"
                  key={cuisine}
                  onClick={() =>
                    toggleArrayItem(selectedCuisines, cuisine, setSelectedCuisines)
                  }
                  className={`px-3 py-1 rounded-lg text-xs font-medium border transition ${
                    active
                      ? 'bg-sky-500/20 border-sky-500/40 text-sky-300'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {cuisine}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Lista przepisów lub pusty stan */}
      {filteredRecipes.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-2xl bg-slate-900/50 border border-dashed border-slate-800 space-y-3">
          <Utensils className="w-10 h-10 text-slate-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-300">
              Brak przepisów spełniających kryteria
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {dbConnected
                ? 'Zmień filtry wyszukiwania lub dodaj nowy przepis do bazy danych.'
                : 'Po uruchomieniu serwera Node.js i bazy danych zobaczysz tutaj listę przepisów dopasowanych do Twojej spiżarni.'}
            </p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Wyczyść filtry
              </button>
            )}
            <button
              type="button"
              onClick={() => openFormModal()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-xs font-medium transition"
            >
              <Plus className="w-4 h-4" />
              Utwórz pierwszy przepis
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredRecipes.map((recipe) => {
            const missing = recipe.procent_brakow ?? 0;
            const isFullMatch = missing === 0;
            const isPartialMatch = missing > 0 && missing <= 25;

            return (
              <div
                key={recipe.id}
                onClick={() => openRecipeDetails(recipe)}
                className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 flex flex-col justify-between gap-4 cursor-pointer transition group"
              >
                <div className="space-y-3">
                  {/* Pasek statusu dopasowania i akcji */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border ${
                        isFullMatch
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : isPartialMatch
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      }`}
                    >
                      {isFullMatch
                        ? '100% składników'
                        : `Brakuje ${missing}% składników`}
                    </span>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => handleToggleFavorite(recipe, e)}
                        className={`p-1.5 rounded-lg transition ${
                          recipe.ulubione
                            ? 'text-rose-400 bg-rose-500/10'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800'
                        }`}
                        title="Dodaj do ulubionych"
                      >
                        <Heart
                          className={`w-4 h-4 ${recipe.ulubione ? 'fill-rose-400' : ''}`}
                        />
                      </button>
                      <button
                        onClick={(e) => openFormModal(recipe, e)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                        title="Edytuj przepis"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={(e) => handleDeleteRecipe(recipe.id, e)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
                        title="Usuń przepis"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Tytuł i opis */}
                  <div>
                    <h3 className="text-base font-bold text-white group-hover:text-emerald-400 transition">
                      {recipe.nazwa}
                    </h3>
                    {recipe.opis_krotki && (
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                        {recipe.opis_krotki}
                      </p>
                    )}
                  </div>

                  {/* Tagi kuchni i preferencji dietetycznych */}
                  {(recipe.kuchnia || (recipe.diety && recipe.diety.length > 0)) && (
                    <div className="flex flex-wrap gap-1.5">
                      {recipe.kuchnia && (
                        <span className="text-[10px] px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30 inline-flex items-center gap-1">
                          <Globe className="w-2.5 h-2.5" />
                          {recipe.kuchnia}
                        </span>
                      )}
                      {recipe.diety?.map((tag, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] px-2 py-0.5 rounded-md bg-slate-950 text-slate-300 border border-slate-800"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Wizualizacja brakujących produktów (gdy brakuje <= 25%) */}
                  {isPartialMatch &&
                    recipe.brakujace &&
                    recipe.brakujace.length > 0 && (
                      <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20 space-y-1.5">
                        <p className="text-[11px] font-medium text-amber-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Brakujące produkty (≤ 25%):
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {recipe.brakujace.map((item, idx) => (
                            <span
                              key={idx}
                              className="text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-200"
                            >
                              {item}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                </div>

                {/* Stopka karty: czas, porcje, kalorie */}
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-sky-400" />
                    {recipe.czas} min
                  </span>
                  <span className="flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-purple-400" />
                    {recipe.porcja} porcje
                  </span>
                  <span className="flex items-center gap-1">
                    <Flame className="w-3.5 h-3.5 text-orange-400" />
                    {recipe.kalorycznosc ? `${recipe.kalorycznosc} kcal` : '— kcal'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL SZCZEGÓŁOWEGO PODGLĄDU PRZEPISU I SKALOWANIA PORCJI */}
      {/* ========================================================= */}
      {activeRecipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xl font-bold text-white">{activeRecipe.nazwa}</h3>
                  {activeRecipe.kuchnia && (
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                      Kuchnia {activeRecipe.kuchnia.toLowerCase()}
                    </span>
                  )}
                </div>
                {activeRecipe.opis_krotki && (
                  <p className="text-sm text-slate-400 mt-1">{activeRecipe.opis_krotki}</p>
                )}
              </div>
              <button
                onClick={() => setActiveRecipe(null)}
                className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pasek skalowania porcji oraz przelicznik kalorii */}
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Users className="w-5 h-5 text-emerald-400" />
                <div>
                  <p className="text-xs text-slate-400">Skalowanie przepisu</p>
                  <p className="text-sm font-semibold text-white">
                    Ilość przygotowywanych porcji:
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 rounded-xl p-1">
                  <button
                    onClick={() => setScaledServings((s) => Math.max(1, s - 1))}
                    className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 transition"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-bold text-white">
                    {scaledServings}
                  </span>
                  <button
                    onClick={() => setScaledServings((s) => s + 1)}
                    className="p-2 rounded-lg hover:bg-slate-800 text-slate-300 transition"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <div className="text-right">
                  <p className="text-xs text-slate-400">Kaloryczność całkowita</p>
                  <p className="text-sm font-bold text-orange-400">
                    {activeRecipe.kalorycznosc
                      ? `${activeRecipe.kalorycznosc * scaledServings} kcal (${activeRecipe.kalorycznosc} kcal/porcja)`
                      : 'Brak danych kcal'}
                  </p>
                </div>
              </div>
            </div>

            {/* Lista przeskalowanych składników i instrukcje krok po kroku */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-white uppercase tracking-wider">
                  Wymagane składniki ({scaledServings} porcji)
                </h4>
                <ul className="space-y-2">
                  {activeRecipe.skladniki.map((ing, idx) => {
                    const scale = scaledServings / (activeRecipe.porcja || 1);
                    const scaledAmount = Math.round(ing.qty * scale * 10) / 10;
                    return (
                      <li
                        key={idx}
                        className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between text-sm"
                      >
                        <span className="text-slate-200">{ing.nazwa}</span>
                        <span className="font-semibold text-emerald-400">
                          {scaledAmount} {ing.unit_meas}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                {activeRecipe.sprzet_nazwy &&
                  activeRecipe.sprzet_nazwy.length > 0 && (
                    <div className="pt-3">
                      <h5 className="text-xs font-medium text-slate-400 mb-2 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5 text-purple-400" />
                        Wymagane wyposażenie kuchni:
                      </h5>
                      <div className="flex flex-wrap gap-1.5">
                        {activeRecipe.sprzet_nazwy.map((eq, idx) => (
                          <span
                            key={idx}
                            className="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300"
                          >
                            {eq}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
              </div>

              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-white uppercase tracking-wider">
                  Instrukcja przygotowania
                </h4>
                <ol className="space-y-3">
                  {activeRecipe.kroki.map((step, idx) => (
                    <li
                      key={idx}
                      className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-300 flex gap-3"
                    >
                      <span className="w-6 h-6 rounded-full bg-emerald-500/15 text-emerald-400 font-bold text-xs flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Przycisk zakończenia gotowania i automatycznego odjęcia produktów ze spiżarni */}
            <div className="pt-4 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
              <p className="text-xs text-slate-400 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                Po kliknięciu „Ugotowano” odpowiednia ilość składników zostanie odjęta ze spiżarni.
              </p>
              <button
                onClick={handleCookRecipe}
                disabled={isCooking}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition disabled:opacity-50"
              >
                <ChefHat className="w-4 h-4" />
                {isCooking ? 'Aktualizowanie spiżarni...' : 'Ugotowano! Odejmij składniki'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Formularz dodawania / edycji przepisu (SCRUM-41) */}
      {isFormOpen && (
        <RecipeFormModal
          initial={formInitial}
          onClose={() => setIsFormOpen(false)}
          onSaved={(message) => {
            setIsFormOpen(false);
            setNotice(message);
            loadRecipes();
          }}
        />
      )}
    </main>
  );
}