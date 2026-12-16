import React, { useState } from 'react';

export interface FilterOptions {
  territories: string[];
  portfolios: string[];
  datasets?: string[];
  classifications?: string[];
  excludedYears?: string[];
}

interface FilterPanelProps {
  onFiltersChange: (filters: FilterOptions) => void;
  header?: React.ReactNode;
  years?: string[];
  showArchived?: boolean;
  onShowArchivedChange?: (show: boolean) => void;
  onOpenArchive?: () => void;
}

const TERRITORY_STRUCTURE: Record<string, string[]> = {
  'Belgium/Lux': ['N101', 'N102', 'N106', 'N109'],
  'the Netherlands': ['N103', 'N104', 'N108', 'N110'],
};

const PORTFOLIOS = [
  'Sample Prep',
  'Cell Separation',
  'Cell Culture',
  'Cell Analysis',
  'Imaging',
  'Clinical',
];

const DATASETS = [
  'Tissue Digestion',
  'Microbeads',
  'CGT - Regenerative Medicine',
  'CGT - Translational',
  'Test Environment',
];

const DATASET_CHECK_COLORS: Record<string, string> = {
  'Tissue Digestion': '#facc15',
  'CGT - Regenerative Medicine': '#dc2626',
  'CGT - Translational': '#7dd3fc',
  'Test Environment': '#a855f7',
  'Microbeads': '#22c55e',
};

const CLASSIFICATIONS = [
  { value: 'high', label: 'Miltenyi committed user' },
  { value: 'medium', label: 'Unclear/Mixed Miltenyi usage' },
  { value: 'low', label: 'Competition usage' },
  { value: 'none', label: 'No insight into article' },
];

const FilterPanel: React.FC<FilterPanelProps> = ({ onFiltersChange: onFiltersChangeProp, header, years = [], showArchived = false, onShowArchivedChange, onOpenArchive }) => {
  const [expandedCountry, setExpandedCountry] = useState<string[]>([]);
  const [selectedClassifications, setSelectedClassifications] = useState<string[]>(CLASSIFICATIONS.map(c => c.value));
  const [excludedYears, setExcludedYears] = useState<string[]>([]);
  const onFiltersChange = (f: FilterOptions) => onFiltersChangeProp({ classifications: selectedClassifications, excludedYears, ...f });

  const handleYearChange = (year: string) => {
    const next = excludedYears.includes(year) ? excludedYears.filter(y => y !== year) : [...excludedYears, year];
    setExcludedYears(next);
    onFiltersChangeProp({ territories: selectedTerritories, portfolios: selectedPortfolios, datasets: selectedDatasets, classifications: selectedClassifications, excludedYears: next });
  };

  const handleClassificationChange = (value: string) => {
    const next = selectedClassifications.includes(value)
      ? selectedClassifications.filter(c => c !== value)
      : [...selectedClassifications, value];
    setSelectedClassifications(next);
    onFiltersChangeProp({ territories: selectedTerritories, portfolios: selectedPortfolios, datasets: selectedDatasets, classifications: next, excludedYears });
  };
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>(['N101', 'N102', 'N106', 'N109', 'N101', 'N103', 'N104', 'N108', 'N110']);
  const [selectedPortfolios, setSelectedPortfolios] = useState<string[]>(PORTFOLIOS);
  const [selectedDatasets, setSelectedDatasets] = useState<string[]>(DATASETS);

  const handleTerritoryChange = (territory: string) => {
    const newTerritories = selectedTerritories.includes(territory)
      ? selectedTerritories.filter(t => t !== territory)
      : [...selectedTerritories, territory];
    setSelectedTerritories(newTerritories);
    onFiltersChange({ territories: newTerritories, portfolios: selectedPortfolios, datasets: selectedDatasets });
  };

  const handleSelectAllTerritories = (country: string) => {
    const countryTerritories = TERRITORY_STRUCTURE[country];
    const allSelected = countryTerritories.every(t => selectedTerritories.includes(t));
    
    const next = allSelected
      ? selectedTerritories.filter(t => !countryTerritories.includes(t))
      : [...selectedTerritories, ...countryTerritories.filter(t => !selectedTerritories.includes(t))];
    setSelectedTerritories(next);
    onFiltersChange({ territories: next, portfolios: selectedPortfolios, datasets: selectedDatasets });
  };

  const handlePortfolioChange = (portfolio: string) => {
    const newPortfolios = selectedPortfolios.includes(portfolio)
      ? selectedPortfolios.filter(p => p !== portfolio)
      : [...selectedPortfolios, portfolio];
    setSelectedPortfolios(newPortfolios);
    onFiltersChange({ territories: selectedTerritories, portfolios: newPortfolios, datasets: selectedDatasets });
  };

  const handleSelectAllPortfolios = () => {
    if (selectedPortfolios.length === PORTFOLIOS.length) {
      setSelectedPortfolios([]);
      onFiltersChange({ territories: selectedTerritories, portfolios: [], datasets: selectedDatasets });
    } else {
      setSelectedPortfolios(PORTFOLIOS);
      onFiltersChange({ territories: selectedTerritories, portfolios: PORTFOLIOS, datasets: selectedDatasets });
    }
  };

  const handleDatasetChange = (dataset: string) => {
    const newDatasets = selectedDatasets.includes(dataset)
      ? selectedDatasets.filter(d => d !== dataset)
      : [...selectedDatasets, dataset];
    setSelectedDatasets(newDatasets);
    onFiltersChange({ territories: selectedTerritories, portfolios: selectedPortfolios, datasets: newDatasets });
  };

  const handleSelectAllDatasets = () => {
    if (selectedDatasets.length === DATASETS.length) {
      setSelectedDatasets([]);
      onFiltersChange({ territories: selectedTerritories, portfolios: selectedPortfolios, datasets: [] });
    } else {
      setSelectedDatasets(DATASETS);
      onFiltersChange({ territories: selectedTerritories, portfolios: selectedPortfolios, datasets: DATASETS });
    }
  };

  return (
    <div
      style={{
        width: '280px',
        height: '100%',
        boxSizing: 'border-box',
        flexShrink: 0,
        background: 'linear-gradient(135deg, #ffffff 0%, #f8f9fa 100%)',
        borderRight: '1px solid #e5e7eb',
        padding: '24px',
        overflowY: 'auto',
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
      }}
    >
      <h1 style={{ 
        margin: '0 0 32px 0', 
        fontSize: '24px', 
        fontWeight: '700',
        color: '#111827',
        letterSpacing: '-0.5px'
      }}>
        ScienceMap
      </h1>

      {header}

      {/* Territory Section */}
      <div style={{ marginBottom: '32px' }}>
        <h3 style={{ 
          margin: '0 0 14px 0', 
          fontSize: '13px', 
          fontWeight: '600',
          color: '#374151',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}>
          🗺️ Territory
        </h3>
        
        {Object.entries(TERRITORY_STRUCTURE).map(([country, territories]) => {
          const isExpanded = expandedCountry.includes(country);
          const allSelected = territories.every(t => selectedTerritories.includes(t));
          const hiddenSelection = !isExpanded && !allSelected && territories.some(t => selectedTerritories.includes(t));
          
          return (
            <div key={country} style={{ marginBottom: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '0 4px',
                  cursor: 'pointer',
                  borderRadius: '6px',
                  backgroundColor: isExpanded ? '#f3f4f6' : 'transparent',
                  transition: 'background-color 0.2s'
                }}
                onClick={() => setExpandedCountry(isExpanded ? expandedCountry.filter(c => c !== country) : [...expandedCountry, country])}
              >
                <span style={{ fontSize: '14px', color: hiddenSelection ? '#ea580c' : '#666' }}>
                  {isExpanded ? '▼' : '▶'}
                </span>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    cursor: 'pointer',
                    gap: '8px',
                    flex: 1,
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={() => handleSelectAllTerritories(country)}
                    style={{ 
                      cursor: 'pointer',
                      width: '16px',
                      height: '16px',
                      accentColor: '#ea580c'
                    }}
                  />
                  <span style={{ fontSize: '13px', fontWeight: '500', color: '#1f2937' }}>{country}</span>
                </label>
              </div>
              
              {isExpanded && (
                <div style={{ paddingLeft: '24px', marginTop: '8px' }}>
                  {territories.map((territory) => (
                    <label
                      key={territory}
                      style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '8px', marginBottom: '8px' }}
                    >
                      <input
                        type="checkbox"
                        checked={selectedTerritories.includes(territory)}
                        onChange={() => handleTerritoryChange(territory)}
                        style={{ 
                          cursor: 'pointer',
                          width: '16px',
                          height: '16px',
                          accentColor: '#ea580c'
                        }}
                      />
                      <span style={{ fontSize: '13px', color: '#4b5563' }}>{territory}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Datasets Section */}
      <div style={{ marginBottom: '32px' }}>
        <h3 style={{ 
          margin: '0 0 14px 0', 
          fontSize: '13px', 
          fontWeight: '600',
          color: '#374151',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}>
          🗂️ Datasets
        </h3>
        <div style={{ marginBottom: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px' }}>
            <input
              type="checkbox"
              checked={selectedDatasets.length === DATASETS.length}
              onChange={handleSelectAllDatasets}
              style={{ 
                cursor: 'pointer',
                width: '16px',
                height: '16px',
                accentColor: '#ea580c'
              }}
            />
            <span style={{ fontSize: '13px', fontWeight: '500', color: '#1f2937' }}>Select All</span>
          </label>
        </div>
        {DATASETS.map((dataset) => (
          <label
            key={dataset}
            style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px', marginBottom: '10px' }}
          >
            <input
              type="checkbox"
              checked={selectedDatasets.includes(dataset)}
              onChange={() => handleDatasetChange(dataset)}
              className="dataset-check"
              style={{ 
                cursor: 'pointer',
                width: '16px',
                height: '16px',
                ['--check-color' as any]: DATASET_CHECK_COLORS[dataset] || '#ea580c'
              }}
            />
            <span style={{ fontSize: '13px', color: '#4b5563' }}>{dataset}</span>
          </label>
        ))}
      </div>

      {/* Portfolios Section */}
      <div style={{ marginBottom: '32px' }}>
        <h3 style={{ 
          margin: '0 0 14px 0', 
          fontSize: '13px', 
          fontWeight: '600',
          color: '#374151',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}>
          📊 Portfolios
        </h3>
        <div style={{ marginBottom: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px' }}>
            <input
              type="checkbox"
              checked={selectedPortfolios.length === PORTFOLIOS.length}
              onChange={handleSelectAllPortfolios}
              style={{ 
                cursor: 'pointer',
                width: '16px',
                height: '16px',
                accentColor: '#ea580c'
              }}
            />
            <span style={{ fontSize: '13px', fontWeight: '500', color: '#1f2937' }}>Select All</span>
          </label>
        </div>
        {PORTFOLIOS.map((portfolio) => (
          <label
            key={portfolio}
            style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px', marginBottom: '10px' }}
          >
            <input
              type="checkbox"
              checked={selectedPortfolios.includes(portfolio)}
              onChange={() => handlePortfolioChange(portfolio)}
              style={{ 
                cursor: 'pointer',
                width: '16px',
                height: '16px',
                accentColor: '#ea580c'
              }}
            />
            <span style={{ fontSize: '13px', color: '#4b5563' }}>{portfolio}</span>
          </label>
        ))}
      </div>

      {/* Year of publication */}
      {years.length > 0 && (
      <div style={{ marginBottom: '32px' }}>
        <h3 style={{ margin: '0 0 14px 0', fontSize: '13px', fontWeight: '600', color: '#374151', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
          📅 Year of publication
        </h3>
        {years.map((year) => (
          <label key={year} style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px', marginBottom: '10px' }}>
            <input
              type="checkbox"
              checked={!excludedYears.includes(year)}
              onChange={() => handleYearChange(year)}
              style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#ea580c' }}
            />
            <span style={{ fontSize: '13px', color: '#4b5563' }}>{year}</span>
          </label>
        ))}
      </div>
      )}

      {/* Archive (cards flagged as irrelevant) */}
      <div style={{ marginBottom: '32px' }}>
        <h3
          onClick={onOpenArchive}
          title="Open archive overview"
          style={{ margin: '0 0 14px 0', fontSize: '13px', fontWeight: '600', color: '#374151', textTransform: 'uppercase', letterSpacing: '0.5px', cursor: 'pointer', textDecoration: 'underline' }}
        >
          &#128230; Archive &rsaquo;
        </h3>
        <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px', marginBottom: '10px' }}>
          <input
            type="checkbox"
            checked={showArchived}
            onChange={() => onShowArchivedChange?.(!showArchived)}
            style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#ea580c' }}
          />
          <span style={{ fontSize: '13px', color: '#4b5563' }}>Show archived (irrelevant)</span>
        </label>
      </div>

      {/* Miltenyi usage (classification confidence) */}
      <div style={{ marginBottom: '32px' }}>
        <h3 style={{ 
          margin: '0 0 14px 0', 
          fontSize: '13px', 
          fontWeight: '600',
          color: '#374151',
          textTransform: 'uppercase',
          letterSpacing: '0.5px'
        }}>
          🧪 Miltenyi usage
        </h3>
        {CLASSIFICATIONS.map(({ value, label }) => (
          <label
            key={value}
            style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', gap: '10px', marginBottom: '10px' }}
          >
            <input
              type="checkbox"
              checked={selectedClassifications.includes(value)}
              onChange={() => handleClassificationChange(value)}
              style={{ cursor: 'pointer', width: '16px', height: '16px', accentColor: '#ea580c' }}
            />
            <span style={{ fontSize: '13px', color: '#4b5563' }}>{label}</span>
          </label>
        ))}
      </div>
    </div>
  );
};

export default FilterPanel;













