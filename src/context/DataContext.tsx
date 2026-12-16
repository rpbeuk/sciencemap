import type { ReactNode } from 'react';
import { createContext, useContext, useState, useEffect } from 'react';
import { getCardKey } from '../utils/cardActions';
import { getPublications, type Publication as SupabasePublication } from '../utils/supabaseClient';

// Helper function to get coordinates from country + zipcode using country-aware database
let zipcodeCountryDatabase: Record<string, any> = {};

const loadZipcodeCountryDatabase = async (): Promise<Record<string, any>> => {
  if (Object.keys(zipcodeCountryDatabase).length > 0) return zipcodeCountryDatabase;
  
  try {
    const response = await fetch('/sciencemap/zipcode_country_coordinates.json');
    if (response.ok) {
      zipcodeCountryDatabase = await response.json();
      console.log('Loaded country-aware zipcode database with', Object.keys(zipcodeCountryDatabase).length, 'entries');
      return zipcodeCountryDatabase;
    }
  } catch (err) {
    console.warn('Could not load country-aware zipcode database:', err);
  }
  
  return {};
};

const getCoordinatesForZipcodeAndCountry = (zipcode: string, country: string, db: Record<string, any>): [number, number] => {
  if (!zipcode || !country) return [51.5, 4.75]; // Default to Benelux center
  
  const cleanZip = String(zipcode).trim();
  
  // Try exact country-zipcode match first (highest priority)
  const countryZipKey = `${country}|${cleanZip}`;
  if (db[countryZipKey]?.coordinates) {
    return db[countryZipKey].coordinates;
  }
  
  // Fallback: try any zipcode match with this country (for partial matches)
  const countryMatches = Object.entries(db)
    .filter(([k]) => k.startsWith(`${country}|`) && k.includes(cleanZip))
    .map(([, v]: [string, any]) => v);
  
  if (countryMatches.length > 0 && countryMatches[0]?.coordinates) {
    return countryMatches[0].coordinates;
  }
  
  // Final fallback: return Benelux center
  return [51.5, 4.75];
};

// Strip a leading "Department of/for (the)" so only the essential words remain
export const cleanDepartmentName = (name: string): string => {
  const cleaned = name.replace(/^\s*(department|dept\.?)\s+(of|for)\s+(the\s+)?/i, '').trim();
  return cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : name;
};

export interface Publication {
  pmid: number;
  title: string;
  authors: string;
  lastAuthor?: string;
  year: number;
  journal: string;
  summary: string;
  city: string;
  institute: string;
  country: string;
  territory?: string;
  department?: string;
  sampleType?: string;
  enzymes?: string;
  instrument?: string;
  miltenyiProduct?: string;
  crm_level_1?: string;
  crm_level_3?: string;
  zipcode?: number;
  dataset_tag?: string;
  // Every dataset this (merged) publication appears in; dataset_tag is the primary one
  datasetTags?: string[];
  cardKeys?: string[];
  relevanceByDataset?: Record<string, number | undefined>;
  tags?: string[];
  doi?: string;
  details?: Record<string, string>;
  classification?: string;
  people?: Person[];
  relevance?: number;
}

const DETAIL_FIELDS: [string, string][] = [
  ['sample_species', 'Species'],
  ['sample_type', 'Starting sample'],
  ['blood_product', 'Blood product'],
  ['sample_state', 'Sample state'],
  ['research_stage', 'Research stage'],
  ['enzymes', 'Enzymes'],
  ['cell_selection_method', 'Cell selection'],
  ['instrument', 'Instrument'],
  ['miltenyi_product', 'Miltenyi product'],
  ['cytokines', 'Cytokines'],
  ['culture_medium', 'Culture medium'],
  ['medium', 'Culture medium'],
  ['culture_timeframe', 'Culture time'],
  ['cell_activation_reagent', 'Activation reagent'],
  ['target_antigen', 'Target antigen'],
  ['transduction_method', 'Transduction'],
  ['engineering_method', 'Engineering'],
];

export const CLASSIFICATION_LABELS: Record<string, string> = {
  high: 'Miltenyi committed user',
  medium: 'Unclear/Mixed Miltenyi usage',
  low: 'Competition usage',
  none: 'No insight into article',
};

// Records without a Miltenyi classification (older datasets) stay unclassified. Classified records whose
// article could not be read (no PDF/summary, or no extracted details) get their own category.
const getClassification = (pub: any): string | undefined => {
  if (!pub.classification_confidence) return undefined;
  // Datasets with an explicit usage classification are used as delivered
  if ('usage_confidence' in pub) return String(pub.classification_confidence).toLowerCase();
  const summary = String(pub.summary || '').trim().toLowerCase();
  const noSummary = !summary || summary.startsWith('pdf not found');
  if (noSummary || Object.keys(extractDetails(pub)).length === 0) return 'none';
  return String(pub.classification_confidence).toLowerCase();
};

export interface Person {
  name: string;
  role: string;
  email: string;
  isLast?: boolean;
}

const isBlank = (s: string) => !s || s.trim().toUpperCase() === 'NA';

// "all_emails" and "all_roles" are ";"-separated lists in author order. Roles can contain ";" themselves,
// so fragments starting with a lowercase letter are joined to the previous role.
const extractPeople = (pub: any): Person[] => {
  if (!pub.all_emails) return [];
  const emails = String(pub.all_emails).split(';').map(s => s.trim());
  const names = String(pub.authors || '').split(';').map(s => s.trim());
  const roles: string[] = [];
  String(pub.all_roles || '').split(';').forEach(f => {
    const t = f.trim();
    if (roles.length && /^[a-z]/.test(t)) roles[roles.length - 1] += '; ' + t;
    else roles.push(t);
  });
  // Surplus fragments come from roles that contain ";" themselves: join the shortest non-NA fragment
  // (most likely a qualifier) onto its non-NA predecessor until the count matches the authors.
  while (roles.length > emails.length) {
    let best = -1;
    for (let k = 1; k < roles.length; k++) {
      if (isBlank(roles[k]) || isBlank(roles[k - 1])) continue;
      if (best < 0 || roles[k].length < roles[best].length) best = k;
    }
    if (best < 0) break;
    roles[best - 1] += '; ' + roles[best];
    roles.splice(best, 1);
  }
  const rolesAligned = roles.length > 0;
  const lastEmail = String(pub.last_author_email || '').trim().toLowerCase();
  let lastIdx = lastEmail ? emails.findIndex(e => e.toLowerCase() === lastEmail) : -1;
  if (lastIdx < 0) lastIdx = emails.length - 1;
  return emails.map((email, i) => {
    let role = rolesAligned ? roles[i] || '' : '';
    if (roles.length !== emails.length && lastEmail && email.toLowerCase() === lastEmail) role = String(pub.last_author_role || role);
    return {
      name: isBlank(names[i]) ? '' : names[i],
      role: isBlank(role) ? '' : role,
      email: isBlank(email) ? '' : email,
      isLast: i === lastIdx,
    };
  });
};

const extractDetails = (pub: any): Record<string, string> => {
  const out: Record<string, string> = {};
  DETAIL_FIELDS.forEach(([key, label]) => {
    const v = pub[key];
    if (key === 'classification_confidence' && typeof v === 'string') {
      const usage = CLASSIFICATION_LABELS[v.trim().toLowerCase()];
      if (usage) out[label] = usage;
      return;
    }
    const t = typeof v === 'string' ? v.trim() : '';
    if (t && !['not specified', 'none', 'na', 'n/a'].includes(t.toLowerCase())) out[label] = t;
  });
  return out;
};

export interface Department {
  name: string;
  publications: Publication[];
}

export interface Institution {
  name: string;
  city: string;
  postalCode: string;
  country: string;
  coordinates: [number, number];
  publications: Publication[];
  departments: Department[];
}

interface DataContextType {
  publications: Publication[];
  institutions: Institution[];
  selectedInstitution: Institution | null;
  selectedPublication: Publication | null;
  setSelectedInstitution: (inst: Institution | null) => void;
  setSelectedPublication: (pub: Publication | null) => void;
  loading: boolean;
  error: string | null;
  useSupabase: boolean;
  loadSupabaseData: () => Promise<void>;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [publications, setPublications] = useState<Publication[]>([]);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [selectedInstitution, setSelectedInstitution] = useState<Institution | null>(null);
  const [selectedPublication, setSelectedPublication] = useState<Publication | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useSupabase, setUseSupabase] = useState(false);

  // Check if Supabase is available
  useEffect(() => {
    // First try to load enriched publications from JSON
    const loadEnrichedData = async () => {
      try {
        console.log('Loading enriched publications and geographic index...');
        
        // Load country-aware zipcode database
        const zipcodeDb = await loadZipcodeCountryDatabase();
        
        const [enrichedResponse, geoResponse] = await Promise.all([
          fetch('/sciencemap/enriched_publications.json', { cache: 'no-cache' }),
          fetch('/sciencemap/geo_index.json'),
        ]);
        
        if (!enrichedResponse.ok || !geoResponse.ok) {
          throw new Error('Failed to load enriched data');
        }
        
        const enrichedPubs = await enrichedResponse.json();
        const geoIndex = await geoResponse.json();
        
        console.log(`Loaded ${enrichedPubs.length} enriched publications with ${Object.keys(geoIndex).length} geographic locations`);
        
        // Load CRM mappings for department data
        let crmMappings: Record<number, string> = {};
        try {
          const mappingResponse = await fetch('/sciencemap/crm_mappings.json');
          const mappings: Array<{ pmid: number; crm_level_3: string }> = await mappingResponse.json();
          crmMappings = Object.fromEntries(mappings.map(m => [m.pmid, m.crm_level_3]));
          console.log('Loaded CRM mappings:', Object.keys(crmMappings).length);
        } catch (err) {
          console.warn('Could not load CRM mappings:', err);
        }
        
        // Group publications by ZIPCODE (location-based clustering)
        const locationMap = new Map<string, Institution>();
        
        enrichedPubs.forEach((pub: any) => {
          const zipcode = pub.zipcode ? String(parseInt(pub.zipcode)) : null;
          const instName = pub.crm_level_1 || 'Unknown Institute';
          const city = pub.lastauthorcity || pub.last_author_city || 'Unknown City';
          const rawCountry = pub.lastauthorcountry || pub.last_author_country || 'Unknown';
          const country = rawCountry === 'Netherlands' ? 'the Netherlands' : rawCountry;
          
          if (!zipcode || !country) return; // Skip publications without zipcode or country
          
          // Use country-zipcode as the primary key for location clustering
          const locationKey = `${country}|${zipcode}`;
          
          if (!locationMap.has(locationKey)) {
            // Get coordinates using country-aware lookup
            const coords = getCoordinatesForZipcodeAndCountry(zipcode, country, zipcodeDb);
            locationMap.set(locationKey, {
              name: `${instName} (${zipcode})`,
              city: city,
              postalCode: zipcode,
              country: country,
              coordinates: coords,
              publications: [],
              departments: [],
            });
          }
          
          const location = locationMap.get(locationKey)!;
          const publication: Publication = {
            pmid: pub.pmid,
            title: pub.title || '',
            authors: '',
            year: Number(pub.year) || 0,
            journal: pub.journal || '',
            summary: pub.summary || '',
            city: city,
            institute: instName,
            country: country,
            territory: pub.territory || '',
            department: pub.crm_level_3 || crmMappings[pub.pmid] || 'General',
            crm_level_1: instName,
            crm_level_3: pub.crm_level_3 || crmMappings[pub.pmid] || 'General',
            tags: pub.tags || [],
            dataset_tag: pub.dataset_tag,
            doi: pub.doi || undefined,
            details: extractDetails(pub),
            people: extractPeople(pub),
            relevance: typeof pub.relevance === 'number' ? pub.relevance : undefined,
            classification: getClassification(pub),
          };
          location.publications.push(publication);
        });
        
        // The same publication can occur in several datasets: merge it into one record carrying all dataset tags
        const DATASET_PRIORITY = ['tissue-digestion', 'cgt-regenerative-medicine', 'cgt-translational', 'microbeads', 'test-environment'];
        const GENERIC_DEPTS = ['general', 'unknown department', 'unknown'];
        const CLASS_RANK: Record<string, number> = { none: 0, low: 1, medium: 2, high: 3 };
        const pubIdentity = (p: Publication) =>
          p.pmid ? `pmid:${p.pmid}` : p.doi ? `doi:${p.doi.toLowerCase()}` : `title:${p.title.trim().toLowerCase()}`;
        const mergeGroup = (group: Publication[]): Publication => {
          if (group.length === 1) {
            const p = group[0];
            return { ...p, datasetTags: [p.dataset_tag || ''], cardKeys: [getCardKey(p)], relevanceByDataset: { [p.dataset_tag || '']: p.relevance } };
          }
          const sorted = [...group].sort((a, b) =>
            DATASET_PRIORITY.indexOf(a.dataset_tag || '') - DATASET_PRIORITY.indexOf(b.dataset_tag || ''));
          const primary = sorted[0];
          const richest = [...group].sort((a, b) => Object.keys(b.details || {}).length - Object.keys(a.details || {}).length)[0];
          const dept = sorted.map(p => p.department || 'General').find(d => !GENERIC_DEPTS.includes(d.toLowerCase())) || primary.department;
          const classes = group.map(p => p.classification).filter((c): c is string => !!c);
          return {
            ...primary,
            department: dept,
            crm_level_3: dept,
            year: group.map(p => p.year).find(y => y) || 0,
            summary: group.map(p => p.summary).sort((a, b) => b.length - a.length)[0] || '',
            tags: Array.from(new Set(group.flatMap(p => p.tags || []))),
            details: { ...Object.assign({}, ...sorted.map(p => p.details || {}).reverse()), ...(richest.details || {}) },
            people: group.map(p => p.people || []).sort((a, b) => b.length - a.length)[0],
            classification: classes.sort((a, b) => (CLASS_RANK[b] ?? 0) - (CLASS_RANK[a] ?? 0))[0],
            datasetTags: sorted.map(p => p.dataset_tag || ''),
            cardKeys: sorted.map(p => getCardKey(p)),
            relevanceByDataset: Object.fromEntries(sorted.map(p => [p.dataset_tag || '', p.relevance])),
          };
        };
        locationMap.forEach(location => {
          const groups = new Map<string, Publication[]>();
          location.publications.forEach(p => {
            const k = pubIdentity(p);
            groups.set(k, [...(groups.get(k) || []), p]);
          });
          location.publications = Array.from(groups.values()).map(mergeGroup);
        });

        // Create departments for each location
        const institutions = Array.from(locationMap.values()).map(location => {
          const deptMap = new Map<string, Publication[]>();
          
          location.publications.forEach(pub => {
            const dept = cleanDepartmentName(pub.department || 'General');
            if (!deptMap.has(dept)) {
              deptMap.set(dept, []);
            }
            deptMap.get(dept)!.push(pub);
          });
          
          const departments: Department[] = Array.from(deptMap.entries())
            .map(([name, pubs]) => ({ name, publications: pubs }));
          
          return {
            ...location,
            departments,
          };
        });
        
        setInstitutions(institutions);
        const allPubs = institutions.flatMap(inst => inst.publications);
        setPublications(allPubs);
        console.log(`Loaded ${institutions.length} unique zipcode locations with ${allPubs.length} total publications`);
        setUseSupabase(true);
        return;
      } catch (err) {
        console.warn('Could not load enriched data:', err);
      }
      
      // Fallback: load from institutions_data.json
      try {
        console.log('Falling back to institutions_data.json...');
        const response = await fetch('/sciencemap/institutions_data.json');
        if (!response.ok) throw new Error('Failed to load institutions data');
        
        const rawInstitutions = await response.json();
        console.log('Loaded institutions from JSON:', rawInstitutions.length);
        
        // Load CRM mappings
        let crmMappings: Record<number, string> = {};
        try {
          const mappingResponse = await fetch('/sciencemap/crm_mappings.json');
          const mappings: Array<{ pmid: number; crm_level_3: string }> = await mappingResponse.json();
          crmMappings = Object.fromEntries(mappings.map(m => [m.pmid, m.crm_level_3]));
        } catch (err) {
          console.warn('Could not load CRM mappings:', err);
        }

        // Transform institutions data
        const transformed: Institution[] = rawInstitutions.map((inst: any) => {
          const publications: Publication[] = inst.publications.map((pub: any) => ({
            pmid: pub.pmid,
            title: pub.title || '',
            authors: pub.authors || '',
            year: new Date().getFullYear(),
            journal: '',
            summary: '',
            city: inst.city,
            institute: inst.name,
            country: inst.country,
            department: crmMappings[pub.pmid] || pub.crm_level_3 || 'General',
            crm_level_1: inst.name,
            crm_level_3: crmMappings[pub.pmid] || pub.crm_level_3 || 'General',
          }));

          // Aggregate by department
          const deptMap = new Map<string, Publication[]>();
          publications.forEach(pub => {
            const dept = cleanDepartmentName(pub.department || 'General');
            if (!deptMap.has(dept)) {
              deptMap.set(dept, []);
            }
            deptMap.get(dept)!.push(pub);
          });

          const departments: Department[] = Array.from(deptMap.entries())
            .map(([name, pubs]) => ({ name, publications: pubs }));

          return {
            name: inst.name,
            city: inst.city,
            postalCode: inst.postal || '',
            country: inst.country,
            coordinates: inst.coordinates as [number, number],
            publications,
            departments,
          };
        });

        setInstitutions(transformed);
        const allPubs = transformed.flatMap(inst => inst.publications);
        setPublications(allPubs);
        console.log('Successfully loaded institutions:', transformed.length);
        console.log('Total publications:', allPubs.length);
        setUseSupabase(true);
        return;
      } catch (err) {
        console.warn('Could not load from JSON, falling back to Supabase:', err);
      }

      // Fallback: Try to load from Supabase
      try {
        setUseSupabase(true);
        await loadSupabaseData();
      } catch (err) {
        console.error('Failed to load from both JSON and Supabase:', err);
        setError('No data available');
        setUseSupabase(false);
      }
    };

    loadEnrichedData();
  }, []);

  const loadSupabaseData = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await getPublications();
      
      if (data.length > 0) {
        // Load CRM mappings from JSON file
        let crmMappings: Record<number, string> = {};
        try {
          const response = await fetch('/sciencemap/crm_mappings.json');
          const mappings: Array<{ pmid: number; crm_level_3: string }> = await response.json();
          crmMappings = Object.fromEntries(mappings.map(m => [m.pmid, m.crm_level_3]));
        } catch (err) {
          console.warn('Could not load CRM mappings from JSON:', err);
        }

        // Transform Supabase publications to app format
        const transformed: Publication[] = data.map((pub: SupabasePublication) => ({
          pmid: pub.pmid,
          title: pub.title || '',
          authors: pub.authors || '',
          year: pub.year || new Date().getFullYear(),
          journal: pub.journal || '',
          summary: pub.summary || '',
          city: pub.lastauthorcity || '',
          institute: '',
          country: pub.lastauthorcountry || '',
          department: crmMappings[pub.pmid] || pub.department || 'General',
          sampleType: pub.sampletype,
          enzymes: pub.enzymes,
          instrument: pub.instrument,
        }));

        setPublications(transformed);

        // Aggregate by institution (city + country) with department grouping
        const instMap = new Map<string, Institution>();
        transformed.forEach((pub) => {
          const key = `${pub.city}-${pub.country}`;
          if (!instMap.has(key)) {
            instMap.set(key, {
              name: pub.city,
              city: pub.city,
              postalCode: '',
              country: pub.country,
              coordinates: [50.8, 4.3], // Default center
              publications: [],
              departments: [],
            });
          }
          const inst = instMap.get(key)!;
          inst.publications.push(pub);
        });

        // Now aggregate publications by department within each institution
        const institutions = Array.from(instMap.values()).map(inst => {
          const deptMap = new Map<string, Publication[]>();
          
          inst.publications.forEach(pub => {
            const dept = cleanDepartmentName(pub.department || 'General');
            if (!deptMap.has(dept)) {
              deptMap.set(dept, []);
            }
            deptMap.get(dept)!.push(pub);
          });

          const departments: Department[] = Array.from(deptMap.entries()).map(
            ([name, publications]) => ({
              name,
              publications,
            })
          );

          return {
            ...inst,
            departments: departments.sort((a, b) => a.name.localeCompare(b.name)),
          };
        });

        setInstitutions(institutions);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      console.error('Supabase load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const value: DataContextType = {
    publications,
    institutions,
    selectedInstitution,
    selectedPublication,
    setSelectedInstitution,
    setSelectedPublication,
    loading,
    error,
    useSupabase,
    loadSupabaseData,
  };

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export const useData = () => {
  const context = useContext(DataContext);
  if (context === undefined) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};

