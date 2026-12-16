import { useEffect, useMemo, useState } from 'react';
import './App.css';
import BeneluxMap from './components/BeneluxMap';
import FilterPanel from './components/FilterPanel';
import { LoginScreen } from './components/LoginScreen';
import type { FilterOptions } from './components/FilterPanel';
import type { User } from './utils/authClient';
import { getCurrentUser, logoutUser } from './utils/authClient';
import { useData, DataProvider } from './context/DataContext';
import { LogOut } from 'lucide-react';
import { CardActions, CardStatusBadge } from './components/CardActions';
import { VisitsOverview } from './components/VisitsOverview';
import { ArchiveOverview } from './components/ArchiveOverview';
import { PeopleTable } from './components/PeopleTable';
import { getCardKey, getJunkKey, loadCardActions } from './utils/cardActions';
import type { CardAction } from './utils/cardActions';

// Mapping of portfolios to their tags
const PORTFOLIO_TAGS: Record<string, string[]> = {
  'Sample Prep': ['tissue digestion', 'cell therapy', 'regenerative medicine'],
  'Cell Separation': ['cell separation'],
  'Cell Culture': ['cell culture'],
  'Cell Analysis': ['cell analysis'],
  'Imaging': ['imaging'],
  'Clinical': ['clinical'],
};

// Publications scoring below this relevance are shown greyed out, below the relevant ones
const UNKNOWN_YEAR = 'Unknown';
const yearKey = (pub: any): string => (pub.year ? String(pub.year) : UNKNOWN_YEAR);

const LOW_RELEVANCE_THRESHOLD = 1.5;
// Datasets with a different score distribution get their own threshold
const DATASET_RELEVANCE_THRESHOLDS: Record<string, number> = { microbeads: 0.5 };
// A merged publication is low-relevance only when every dataset it belongs to scores it low
const isLowRelevance = (pub: any) => {
  const byDataset: Record<string, number | undefined> = pub.relevanceByDataset || { [pub.dataset_tag]: pub.relevance };
  const entries = Object.entries(byDataset);
  return entries.length > 0 && entries.every(([tag, rel]) =>
    typeof rel === 'number' && rel < (DATASET_RELEVANCE_THRESHOLDS[tag] ?? LOW_RELEVANCE_THRESHOLD));
};

// Card fields that are hidden when their portfolio is unchecked
const PORTFOLIO_FIELDS: Record<string, string[]> = {
  'Sample Prep': ['Enzymes'],
  'Cell Separation': ['Cell selection'],
  'Cell Culture': ['Cytokines', 'Culture medium', 'Culture time', 'Activation reagent'],
};

// Mapping of dataset display names to database tags
const DATASET_TAGS: Record<string, string> = {
  'Tissue Digestion': 'tissue-digestion',
  'CGT - Regenerative Medicine': 'cgt-regenerative-medicine',
  'CGT - Translational': 'cgt-translational',
  'Microbeads': 'microbeads',
  'Neuroimmunology': 'neuroimmunology',
};

const DATASET_NAMES: Record<string, string> = Object.fromEntries(Object.entries(DATASET_TAGS).map(([n, t]) => [t, n]));
const DATASET_CHIP_COLORS: Record<string, string> = {
  'tissue-digestion': '#facc15',
  'cgt-regenerative-medicine': '#dc2626',
  'cgt-translational': '#7dd3fc',
  'test-environment': '#a855f7',
  microbeads: '#22c55e',
  neuroimmunology: '#a855f7',
};

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedInstitution, setSelectedInstitution] = useState<any>(null);
  const [selectedDepartment, setSelectedDepartment] = useState<any>(null);
  const [cardActions, setCardActions] = useState<Record<string, CardAction>>({});
  const [showOverview, setShowOverview] = useState(false);
  const [showArchiveOverview, setShowArchiveOverview] = useState(false);
  const [resetViewKey, setResetViewKey] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [pendingOpenKey, setPendingOpenKey] = useState<string | null>(null);
  const [scrollToKey, setScrollToKey] = useState<string | null>(null);

  const openCard = (key: string) => {
    // archived cards are hidden by default: show them first, then open once they are in the list
    if (cardActions[key]?.status === 'archived' && !showArchived) {
      setShowArchived(true);
      setPendingOpenKey(key);
      return;
    }
    for (const inst of filteredInstitutions) {
      const dept = inst.departments.find((d: any) => d.publications.some((p: any) => (p.cardKeys || [getCardKey(p)]).includes(key)));
      if (dept) {
        setSelectedInstitution(inst);
        setSelectedDepartment(dept);
        setShowOverview(false);
        setShowArchiveOverview(false);
        const hit = dept.publications.find((p: any) => (p.cardKeys || [getCardKey(p)]).includes(key));
        setScrollToKey(hit ? getCardKey(hit) : key);
        return;
      }
    }
  };

  useEffect(() => {
    if (pendingOpenKey && showArchived) {
      setPendingOpenKey(null);
      openCard(pendingOpenKey);
    }
  });

  useEffect(() => {
    if (!scrollToKey || !activeDepartment) return;
    const el = document.querySelector<HTMLElement>(`[data-card-key="${CSS.escape(scrollToKey)}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.style.outline = '3px solid #ea580c';
      setTimeout(() => { el.style.outline = ''; }, 2500);
    }
    setScrollToKey(null);
  });

  const refreshCardActions = async () => {
    try {
      setCardActions(await loadCardActions());
    } catch (e) {
      console.warn('Could not load card actions:', e);
    }
  };

  useEffect(() => {
    if (user) refreshCardActions();
  }, [user]);

  const { 
    institutions: supabaseInsts,
    loading: dataLoading,
    error: dataError,
  } = useData();

  // A merged publication shows the status saved under any of its former per-dataset card keys
  const resolvedCardActions = useMemo(() => {
    const out = { ...cardActions };
    supabaseInsts.forEach((inst: any) => inst.publications.forEach((p: any) => {
      const keys: string[] = p.cardKeys || [];
      if (keys.length < 2 || out[keys[0]]) return;
      const alt = keys.find(k => out[k] && out[k].status !== 'archived');
      if (alt) out[keys[0]] = out[alt]; // keeps its original card_key so updates hit the saved row
    }));
    return out;
  }, [cardActions, supabaseInsts]);

  const defaultTerritories = ['N101', 'N102', 'N106', 'N109', 'N101', 'N103', 'N104', 'N108', 'N110'];
  const defaultPortfolios = ['Sample Prep', 'Cell Separation', 'Cell Culture', 'Cell Analysis', 'Imaging', 'Clinical'];
  const defaultDatasets = ['Tissue Digestion', 'CGT - Regenerative Medicine', 'CGT - Translational', 'Microbeads', 'Neuroimmunology'];

  // Check if user is logged in on mount
  useEffect(() => {
    const checkUser = async () => {
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      setIsLoading(false);
    };
    checkUser();
  }, []);

  // Always start with all territories, portfolios and datasets visible (FilterPanel also starts fully selected)
  const [filters, setFilters] = useState<FilterOptions>({
    territories: defaultTerritories,
    portfolios: defaultPortfolios,
    datasets: defaultDatasets,
    classifications: ['high', 'medium', 'low', 'none'],
  });

  const handleLogout = () => {
    logoutUser();
    setUser(null);
  };

  // Show loading state
  if (isLoading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)' }} />;
  }

  // Show login screen if not authenticated
  if (!user) {
    return <LoginScreen onLoginSuccess={setUser} />;
  }

  // Show error if data failed to load
  if (dataError) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#fff', fontSize: '16px', color: '#c00', padding: '20px', textAlign: 'center' }}>
      <div>
        <h2>Error Loading Data</h2>
        <p>{dataError}</p>
        <button onClick={() => window.location.reload()} style={{ padding: '8px 16px', background: '#007bff', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          Reload Page
        </button>
      </div>
    </div>;
  }

  // Show loading if data is still loading
  if (dataLoading) {
    return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', background: '#f5f5f5', fontSize: '16px', color: '#666' }}>
      Loading map data...
    </div>;
  }

  // Get all tags from selected portfolios
  const selectedTags = filters.portfolios.flatMap(portfolio => PORTFOLIO_TAGS[portfolio] || []);

  const availableYears = Array.from(new Set(supabaseInsts.flatMap((inst: any) => inst.publications.map(yearKey))))
    .sort((a, b) => (a === UNKNOWN_YEAR ? 1 : b === UNKNOWN_YEAR ? -1 : Number(b) - Number(a)));

  // Get all dataset tags from selected datasets
  const selectedDatasetTags = (filters.datasets || defaultDatasets).map(dataset => DATASET_TAGS[dataset]).filter(Boolean);

  // Card keys of a publication that belong to the datasets that are active right now
  const activeKeysOf = (pub: any): string[] =>
    (pub.cardKeys || [getCardKey(pub)]).filter((k: string) => selectedDatasetTags.includes(k.split(':')[0]));
  // Archived by 'flag as junk' (all datasets), or in every active dataset ('flag as irrelevant')
  const archiveInfo = (pub: any): { action: any; keys: string[] } | null => {
    const junk = cardActions[getJunkKey(pub)];
    if (junk?.status === 'archived') return { action: junk, keys: [getJunkKey(pub)] };
    const act = activeKeysOf(pub);
    if (act.length && act.every(k => cardActions[k]?.status === 'archived')) return { action: cardActions[act[0]], keys: act };
    return null;
  };
  const actionOf = (pub: any) => archiveInfo(pub)?.action || resolvedCardActions[getCardKey(pub)];

  // Filter by territory, portfolio tags, and dataset tags (an empty selection shows nothing)
  const matchesFilters = (pub: any) => {
    const pubTags = pub.tags || [];
    return (
      (showArchived || !archiveInfo(pub)) &&
      filters.territories.includes(pub.territory) &&
      pubTags.some((tag: string) => selectedTags.includes(tag)) &&
      (pub.datasetTags || [pub.dataset_tag]).some((t: string) => selectedDatasetTags.includes(t)) &&
      // records without a classification (older datasets) are not affected by this filter
      !(filters.excludedYears || []).includes(yearKey(pub)) &&
      (!pub.classification || (filters.classifications || ['high', 'medium', 'low', 'none']).includes(pub.classification))
    );
  };

  // Keep only matching publications inside each location/department so counts and panels respect the filters
  const filteredInstitutions = supabaseInsts
    .map(inst => ({
      ...inst,
      publications: inst.publications.filter(matchesFilters),
      departments: inst.departments
        .map((dept: any) => ({ ...dept, publications: dept.publications.filter(matchesFilters) }))
        .filter((dept: any) => dept.publications.length > 0),
    }))
    .filter(inst => inst.publications.length > 0);

  const visibleCardKeys = new Set(
    filteredInstitutions.flatMap(inst => inst.publications.flatMap((p: any) => p.cardKeys || [getCardKey(p)]))
  );

  const activeInstitution = selectedInstitution
    ? filteredInstitutions.find(i => i.name === selectedInstitution.name) || null
    : null;
  // The 'all departments' view lists every card of the institution
  const activeDepartment = selectedDepartment?.isAll
    ? (activeInstitution ? { name: 'All departments', isAll: true, publications: activeInstitution.publications } : null)
    : selectedDepartment
      ? activeInstitution?.departments.find((d: any) => d.name === selectedDepartment.name) || null
      : null;

  // Same property rows, in the same order, on every card of the open department
  const propertyRows: [string, (p: any) => string | undefined][] = [];
  if (activeDepartment) {
    const pubs: any[] = activeDepartment.publications;
    if (pubs.some(p => p.year > 0 || p.journal)) propertyRows.push(['Journal', p => [p.year > 0 ? String(p.year) : '', p.journal || ''].filter(Boolean).join(' - ') || undefined]);
    const labels: string[] = [];
    pubs.forEach(p => Object.keys(p.details || {}).forEach(l => { if (!labels.includes(l)) labels.push(l); }));
    // each portfolio checkbox also controls the card field that belongs to it
    const hiddenLabels = Object.entries(PORTFOLIO_FIELDS)
      .filter(([portfolio]) => !filters.portfolios.includes(portfolio))
      .flatMap(([, fields]) => fields);
    labels.filter(l => !hiddenLabels.includes(l)).forEach(l => propertyRows.push([l, p => p.details?.[l]]));
  }

  return (
    <div style={{ 
      display: 'flex',
      width: '100vw', 
      height: '100vh', 
      margin: 0, 
      padding: 0, 
      overflow: 'hidden',
      backgroundColor: '#f5f5f5',
      position: 'relative',
    }}>
      <FilterPanel
        onFiltersChange={setFilters}
        years={availableYears}
        showArchived={showArchived}
        onShowArchivedChange={setShowArchived}
        onOpenArchive={() => setShowArchiveOverview(true)}
        header={
          <div style={{
            margin: '-16px 0 24px 0',
            paddingBottom: '16px',
            borderBottom: '1px solid #e5e7eb',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ flex: 1, minWidth: 0, fontWeight: 500, color: '#1f2937', wordBreak: 'break-all' }}>
                👤 <span style={{ color: '#6b7280', fontWeight: 400 }}>{user.role === 'manager' ? 'Manager' : 'Employee'}</span>
              </span>
              <button
                onClick={handleLogout}
                title="Logout"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  background: 'transparent',
                  color: '#6b7280',
                  border: 'none',
                  padding: '4px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <LogOut size={16} />
              </button>
            </div>
            <button
              onClick={() => setShowOverview(true)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                margin: '0 -8px', padding: '8px', background: 'white', color: '#1f2937',
                border: '1px solid #d1d5db', borderRadius: '6px', cursor: 'pointer',
                fontSize: '13px', fontWeight: 600, boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
              }}
            >
              <span>🎯 Visits overview</span>
              <span style={{ color: '#9ca3af', fontSize: '16px' }}>›</span>
            </button>
          </div>
        }
      />

      {showArchiveOverview && (
        <ArchiveOverview actions={cardActions} isManager={user.role === 'manager'} onOpenCard={openCard} onChanged={refreshCardActions} onClose={() => setShowArchiveOverview(false)} />
      )}
      {showOverview && (
        <VisitsOverview actions={cardActions} visibleKeys={visibleCardKeys} onOpenCard={openCard} onClose={() => setShowOverview(false)} />
      )}
      
      <div style={{ 
        flex: 1,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#f5f5f5'
      }}>
        <div style={{ 
          width: '1024px', 
          height: '800px', 
          overflow: 'hidden',
          border: '3px solid red',
          boxSizing: 'border-box',
          position: 'relative',
          flex: '0 0 auto',
          display: 'flex',
        }}>
          <div style={{ flex: 1 }}>
            <BeneluxMap
              institutions={filteredInstitutions}
              cardActions={resolvedCardActions}
              selectedInstitution={activeInstitution}
              selectedDepartment={activeDepartment}
              onInstitutionClick={(inst: any) => {
                // clicking the already-open institution node shows all of its cards
                if (inst && selectedInstitution && inst.name === selectedInstitution.name) {
                  setSelectedDepartment({ name: 'All departments', isAll: true });
                } else {
                  setSelectedInstitution(inst);
                  // a single card: skip the department step and open it directly
                  if (inst && inst.publications?.length === 1 && inst.departments?.length === 1) {
                    setSelectedDepartment(inst.departments[0]);
                  }
                }
              }}
              onDepartmentClick={setSelectedDepartment}
              resetViewKey={resetViewKey}
            />
          </div>

          <div style={{
            position: 'absolute',
            bottom: '12px',
            left: '12px',
            zIndex: 500,
            background: 'white',
            padding: '8px 10px',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)',
            fontSize: '12px',
            fontFamily: 'Arial, sans-serif',
          }}>
            {[
              ['Tissue Digestion', '#facc15'],
              ['Microbeads', '#22c55e'],
    ['Neuroimmunology', '#a855f7'],
              ['CGT - Regenerative Medicine', '#dc2626'],
              ['CGT - Translational', '#7dd3fc'],
                      ].map(([label, color]) => (
              <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '2px 0' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '50%', background: color, border: '1px solid #000', display: 'inline-block' }} />
                {label}
              </div>
            ))}
            <div style={{ borderTop: '1px solid #e5e7eb', marginTop: '4px', paddingTop: '4px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '2px 0' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '50%', border: '3px solid #f97316', boxSizing: 'border-box', display: 'inline-block' }} />
                Flagged target
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', margin: '2px 0' }}>
                <span style={{ width: '12px', height: '12px', borderRadius: '50%', border: '3px solid #16a34a', boxSizing: 'border-box', display: 'inline-block' }} />
                All flagged visited
              </div>
            </div>
          </div>

          {activeDepartment && (
            <div style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              left: '280px',
              backgroundColor: 'white',
              overflowY: 'auto',
              overflowX: 'hidden',
              padding: '16px',
              fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
              fontSize: '13px',
              zIndex: 1000,
            }}>
              <div style={{ marginBottom: '16px' }}>
                <button
                  onClick={() => {
                    setSelectedDepartment(null);
                    // an institute with a single card has no department step: go back to the overview
                    if (activeInstitution && activeInstitution.publications.length === 1) {
                      setSelectedInstitution(null);
                      setResetViewKey(k => k + 1);
                    }
                  }}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#ea580c',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '12px',
                  }}
                >
                  ✕ Close
                </button>
              </div>

              {/* CRM Level 1 - Institution Name */}
              {activeDepartment.publications && activeDepartment.publications.length > 0 && (
                <div style={{ 
                  marginBottom: '12px', 
                  fontSize: '12px', 
                  fontWeight: '600', 
                  color: '#666',
                  paddingBottom: '8px',
                  borderBottom: '1px solid #e5e7eb'
                }}>
                  {activeDepartment.publications[0].crm_level_1}
                </div>
              )}

              <h3 style={{ margin: '0 0 16px 0', fontSize: '14px', fontWeight: '600' }}>
                {activeDepartment.name}
              </h3>

              <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'stretch', paddingBottom: '24px' }}>
                {[...activeDepartment.publications].reverse()
                  .map((pub: any) => ({ pub, low: isLowRelevance(pub) }))
                  // stable sort: low-relevance cards go below, original order is kept within each group
                  .sort((a, b) => Number(a.low) - Number(b.low))
                  .map(({ pub, low }, idx: number) => (
                  <div 
                    key={idx}
                    data-card-key={getCardKey(pub)}
                    className={`publication-card${low ? ' low-relevance' : ''}`}
                    style={{
                      flex: '0 0 calc(25% - 9px)',
                      backgroundColor: '#f9fafb',
                      border: '1px solid #e5e7eb',
                      borderRadius: '8px',
                      padding: '12px',
                      minHeight: propertyRows.some(([, get]) => get(pub)) ? '400px' : undefined,
                      display: 'flex',
                      flexDirection: 'column',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      position: 'relative',
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.backgroundColor = '#ffffff';
                      (e.currentTarget as HTMLElement).style.boxShadow = '0 4px 12px rgba(0,0,0,0.15)';
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(-2px)';
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.backgroundColor = '#f9fafb';
                      (e.currentTarget as HTMLElement).style.boxShadow = 'none';
                      (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                    }}
                  >
                    <CardStatusBadge
                      action={actionOf(pub)}
                      cardKey={actionOf(pub)?.card_key || getCardKey(pub)}
                      restoreKeys={archiveInfo(pub)?.keys}
                      onChanged={refreshCardActions}
                    />
                    {/* Paper Title - Always Visible */}
                    {(() => {
                      const doi = pub.doi ? String(pub.doi).trim() : '';
                      const url = doi
                        ? (/^https?:\/\//i.test(doi) ? doi : `https://doi.org/${doi.replace(/^doi:\s*/i, '')}`)
                        : (pub.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pub.pmid}/` : '');
                      return (
                        <h4 style={{ 
                          margin: '0 0 12px 0', 
                          paddingLeft: actionOf(pub) ? '40px' : 0,
                          fontSize: '11px', 
                          fontWeight: '600', 
                          lineHeight: '1.4',
                          color: '#ea580c',
                        }}>
                          {url ? (
                            <a
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open original article"
                              onClick={(e) => e.stopPropagation()}
                              style={{ color: 'inherit', textDecoration: 'none' }}
                              onMouseEnter={(e) => { e.currentTarget.style.textDecoration = 'underline'; }}
                              onMouseLeave={(e) => { e.currentTarget.style.textDecoration = 'none'; }}
                            >
                              {pub.title}
                            </a>
                          ) : pub.title}
                        </h4>
                      );
                    })()}

                    {/* Dataset tags: a publication found in several datasets shows one chip per dataset */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '-4px 0 8px 0' }}>
                      {(pub.datasetTags || [pub.dataset_tag]).map((tag: string) => (
                        <span key={tag} style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 1, fontSize: '9px', padding: '3px 8px', borderRadius: '10px', color: '#1f2937', background: (DATASET_CHIP_COLORS[tag] || '#e5e7eb') + '55', border: `1px solid ${DATASET_CHIP_COLORS[tag] || '#e5e7eb'}` }}>
                          {DATASET_NAMES[tag] || tag}
                        </span>
                      ))}
                    </div>

                    {/* Properties - Always Visible */}
                    <div style={{ fontSize: '10px', color: '#666', lineHeight: '1.35', flex: 1 }}>
                      {propertyRows.map(([label, getValue]) => {
                        const value = getValue(pub);
                        if (!value) return null;
                        return (
                          <div key={label}>
                            <div style={{ marginBottom: '2px', wordBreak: 'break-word' }}>
                              {label === 'Journal' ? value : <><strong>{label}:</strong> {value}</>}
                            </div>
                            {label === 'Journal' && <PeopleTable people={pub.people || []} />}
                          </div>
                        );
                      })}
                    </div>

                    {/* Summary - Shows on Hover */}
                    <div 
                      style={{ 
                        fontSize: '9px', 
                        color: '#666', 
                        lineHeight: '1.4',
                        marginTop: '8px',
                        paddingTop: '8px',
                        borderTop: '1px solid #e5e7eb',
                        maxHeight: 0,
                        overflow: 'hidden',
                        transition: 'max-height 0.3s ease',
                      }}
                      className="card-summary"
                    >
                      {pub.summary && (
                        <div style={{ marginBottom: '6px' }}>
                          <strong style={{ display: 'block', marginBottom: '3px' }}>Summary:</strong>
                          {pub.summary}
                        </div>
                      )}
                    </div>

                    <CardActions
                      pub={pub}
                      user={user}
                      action={actionOf(pub)}
                      archiveKeys={activeKeysOf(pub).filter(k => !cardActions[k])}
                      restoreKeys={archiveInfo(pub)?.keys}
                      junkKey={getJunkKey(pub)}
                      onChanged={refreshCardActions}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function App() {
  return (
    <DataProvider>
      <AppContent />
    </DataProvider>
  );
}

export default App;







