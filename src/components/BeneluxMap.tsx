import React, { useCallback, useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Institution } from '../context/DataContext';
import { getCardKey } from '../utils/cardActions';
import type { CardAction } from '../utils/cardActions';

interface MapProps {
  institutions: Institution[];
  cardActions?: Record<string, CardAction>;
  selectedInstitution: Institution | null;
  selectedDepartment: any | null;
  onInstitutionClick: (inst: Institution) => void;
  onDepartmentClick: (dept: any) => void;
  resetViewKey?: number;
}

const DATASET_COLORS: Record<string, string> = {
  'tissue-digestion': '#facc15',
  'cgt-regenerative-medicine': '#dc2626',
  'cgt-translational': '#7dd3fc',
  'test-environment': '#a855f7',
  'microbeads': '#22c55e',
  'neuroimmunology': '#a855f7',
};
const DEFAULT_FILL = '#ea580c';

// Solid colour for one dataset, or a proportional pie for mixed datasets
const datasetFill = (pubs: any[]): string => {
  const counts: Record<string, number> = {};
  pubs.forEach(p => {
    (p.datasetTags || [p.dataset_tag]).forEach((t: string) => {
      const tag = t && DATASET_COLORS[t] ? t : '';
      counts[tag] = (counts[tag] || 0) + 1;
    });
  });
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const entries = Object.entries(counts);
  const colorOf = (tag: string) => DATASET_COLORS[tag] || DEFAULT_FILL;
  if (entries.length <= 1) return colorOf(entries[0]?.[0] ?? '');
  let acc = 0;
  const stops = entries.map(([tag, n]) => {
    const start = (acc / total) * 100;
    acc += n;
    const end = (acc / total) * 100;
    return `${colorOf(tag)} ${start}% ${end}%`;
  });
  return `conic-gradient(${stops.join(', ')})`;
};

const RING_OPEN = '#f97316';
const RING_DONE = '#16a34a';

// Orange ring: at least one flagged (open) target. Green ring: flagged and all visited.
const ringStyle = (pubs: any[], actions: Record<string, CardAction>): string => {
  let open = 0;
  let done = 0;
  pubs.forEach(p => {
    const a = actions[getCardKey(p)];
    if (a?.status === 'flagged') open++;
    else if (a?.status === 'completed') done++;
    else if (a?.status === 'no_potential') done++;
  });
  if (open > 0) return `4px solid ${RING_OPEN}`;
  if (done > 0) return `4px solid ${RING_DONE}`;
  return '2px solid #000';
};

const BeneluxMap: React.FC<MapProps> = ({
  institutions,
  selectedInstitution,
  cardActions = {},
  onInstitutionClick: onInstitutionClickProp,
  onDepartmentClick: onDepartmentClickProp,
  resetViewKey = 0,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [key: string]: L.CircleMarker }>({});
  const departmentMarkersRef = useRef<L.CircleMarker[]>([]);
  const linesRef = useRef<L.Polyline[]>([]);
  const departmentLabelsRef = useRef<L.Marker[]>([]);
  // Stable wrappers: the parent passes new functions every render, which must not rebuild the map layers
  const institutionClickRef = useRef(onInstitutionClickProp);
  const departmentClickRef = useRef(onDepartmentClickProp);
  institutionClickRef.current = onInstitutionClickProp;
  departmentClickRef.current = onDepartmentClickProp;
  const onInstitutionClick = useCallback((inst: Institution) => institutionClickRef.current(inst), []);
  const onDepartmentClick = useCallback((dept: any) => departmentClickRef.current(dept), []);
  const savedViewRef = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const isAnimatingRef = useRef(false); // Track if we're zooming due to selection

  useEffect(() => {
    // Only initialize once
    if (mapRef.current) return;
    
    if (!containerRef.current) return;

    // Create map with explicit options
    const map = L.map(containerRef.current, {
      center: [51.5, 4.75],
      zoom: 8,
      zoomControl: true,
      attributionControl: true,
      preferCanvas: true,
      zoomAnimation: false,
      maxZoom: 14, // Default max zoom
      minZoom: 2,
    });

    // Add tile layer
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 19,
      minZoom: 2,
      zIndex: 1,
    }).addTo(map);

    // Handle zoom changes to hide department nodes when zooming out
    map.on('zoom', () => {
      const currentZoom = map.getZoom();
      // Only clear if user is manually zooming out (not during animation)
      if (currentZoom < 11 && !isAnimatingRef.current) {
        onInstitutionClick(null as any);
        map.setMaxZoom(14); // Reset to default max zoom
      }
    });
    
    map.on('move', () => {
      // Don't clear on move, only on zoom
    });

    mapRef.current = map;

    // Ensure map size is correct after initialization
    requestAnimationFrame(() => {
      if (mapRef.current) {
        mapRef.current.invalidateSize(false);
      }
    });

    return () => {
      // Cleanup on unmount
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [onInstitutionClick]);

  // Load institutions from matched publications JSON
  useEffect(() => {
    const loadInstitutions = async () => {
      try {
        await fetch('/institutions_data.json');
      } catch (error) {
        console.error('Failed to load institutions data:', error);
      }
    };
    loadInstitutions();
  }, []);

  // Add/update markers when institutions change
  useEffect(() => {
    if (!mapRef.current) return;

    const map = mapRef.current;

    // Remove old markers
    Object.values(markersRef.current).forEach(marker => {
      marker.unbindTooltip();
      map.removeLayer(marker);
    });
    markersRef.current = {};
    const spreadItems: { marker: L.Marker; base: L.LatLng; count: number }[] = []; institutions
    institutions.forEach((institution) => {
      const count = institution.publications.length;
      const color = datasetFill(institution.publications);

      // Create custom icon with publication count
      const icon = L.divIcon({
        html: `
          <div style="
            background: ${color};
            width: 40px;
            height: 40px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            border: ${ringStyle(institution.publications, cardActions)};
            box-sizing: border-box;
            text-shadow: 0 0 3px #fff, 0 0 3px #fff;
            font-weight: bold;
            font-size: 14px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.3);
            font-family: Arial, sans-serif;
          ">
            ${count}
          </div>
        `,
        className: '',
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      });

      const marker = L.marker([institution.coordinates[0], institution.coordinates[1]], {
        icon: icon,
      })
        .addTo(map);
      
      // Add click handler to the marker's DOM element
      const markerElement = marker.getElement();
      if (markerElement) {
        markerElement.addEventListener('click', () => {
          onInstitutionClick(institution as any);
        });
        markerElement.style.cursor = 'pointer';
      }
      
      // Create a popup-like tooltip for hover
      marker.bindTooltip(`
        <div style="font-family: sans-serif; white-space: nowrap;">
          <strong>${institution.name}</strong><br/>
          ${institution.city}, ${institution.country}<br/>
          ${count} publications
        </div>
      `, { permanent: false, direction: 'top', offset: [0, -10] });

      markersRef.current[`${institution.name}-${institution.city}`] = marker as any;
      spreadItems.push({ marker, base: L.latLng(institution.coordinates[0], institution.coordinates[1]), count });
    });

    // Nudge overlapping markers apart (in pixels) and draw a thin line back to the true location
    const MIN_DIST = 22;
    const applySpread = () => {
      linesRef.current.forEach(l => map.removeLayer(l));
      linesRef.current = [];
      const zoom = map.getZoom();
      if (zoom < 8) {
        spreadItems.forEach(item => item.marker.setLatLng(item.base));
        return;
      }
      const placed: L.Point[] = [];
      [...spreadItems].sort((a, b) => b.count - a.count).forEach(item => {
        const p = map.project(item.base, zoom);
        const free = (c: L.Point) => placed.every(q => c.distanceTo(q) >= MIN_DIST);
        let pos = p;
        for (let ring = 1; !free(pos) && ring <= 8; ring++) {
          const r = MIN_DIST * ring;
          const steps = 8 * ring;
          for (let s = 0; s < steps; s++) {
            const ang = (2 * Math.PI * s) / steps;
            const cand = L.point(p.x + r * Math.cos(ang), p.y + r * Math.sin(ang));
            if (free(cand)) { pos = cand; break; }
          }
        }
        placed.push(pos);
        if (pos === p) {
          item.marker.setLatLng(item.base);
        } else {
          const ll = map.unproject(pos, zoom);
          item.marker.setLatLng(ll);
          linesRef.current.push(
            L.polyline([item.base, ll], { color: '#555', weight: 1.5, opacity: 0.7, interactive: false }).addTo(map)
          );
        }
      });
    };
    applySpread();
    map.on('zoomend', applySpread);
    return () => {
      map.off('zoomend', applySpread);
      linesRef.current.forEach(l => map.removeLayer(l));
      linesRef.current = [];
    };
  }, [institutions, cardActions, onInstitutionClick]);

  // Zoom back out to the overview when requested (e.g. closing a single-card institute)
  useEffect(() => {
    if (!mapRef.current || !resetViewKey) return;
    const map = mapRef.current;
    isAnimatingRef.current = true;
    map.setMaxZoom(14);
    const prev = savedViewRef.current;
    savedViewRef.current = null;
    map.flyTo(prev ? prev.center : [51.5, 4.75], prev ? prev.zoom : 8, { duration: 1 });
    const done = () => { isAnimatingRef.current = false; map.off('zoomend', done); };
    map.on('zoomend', done);
  }, [resetViewKey]);

  // Zoom to institution when selected
  useEffect(() => {
    if (!selectedInstitution) { savedViewRef.current = null; return; }
    if (!mapRef.current) return;
    
    const map = mapRef.current;
    // remember the view from before the first node was opened, so it can be restored later
    if (!savedViewRef.current && map.getZoom() < 11) {
      savedViewRef.current = { center: map.getCenter(), zoom: map.getZoom() };
    }
    const targetZoom = 11; // Zoom level to show department details perfectly
    
    // Set flag to prevent zoom event from clearing selection during animation
    isAnimatingRef.current = true;
    
    // Zoom to institution coordinates with smooth animation
    map.flyTo(
      [selectedInstitution.coordinates[0], selectedInstitution.coordinates[1]],
      targetZoom,
      { 
        duration: 1,
        easeLinearity: 0.25,
      }
    );
    
    // Set max zoom to 11 when institution is selected (prevent zooming in further)
    map.setMaxZoom(11);
    
    // Clear animation flag after zoom completes
    const onZoomEnd = () => {
      isAnimatingRef.current = false;
      map.off('zoomend', onZoomEnd);
    };
    map.on('zoomend', onZoomEnd);
  }, [selectedInstitution]);

  // Render department nodes vertically stacked to the right of selected institution
  useEffect(() => {
    if (!mapRef.current) return;
    const map = mapRef.current;

    // Clear existing department markers and labels
    departmentMarkersRef.current.forEach(marker => {
      map.removeLayer(marker);
    });
    departmentLabelsRef.current.forEach(label => {
      map.removeLayer(label);
    });
    departmentMarkersRef.current = [];
    departmentLabelsRef.current = [];

    if (!selectedInstitution || !selectedInstitution.departments) return;

    const instLat = selectedInstitution.coordinates[0];
    const instLng = selectedInstitution.coordinates[1];
    const departments = selectedInstitution.departments;
    // Sort departments by publication count (ascending) - do this early
    const sortedDepartments = [...departments].sort((a: any, b: any) => {
      return (a.publications?.length || 0) - (b.publications?.length || 0);
    });
    
    console.log('DEBUG: Departments before sorting:', departments.map((d: any) => ({ name: d.name, count: d.publications?.length })));
    console.log('DEBUG: Departments after sorting:', sortedDepartments.map((d: any) => ({ name: d.name, count: d.publications?.length })));
    
    // Add CRM Level 1 label south of the highest-count subnode
    if (sortedDepartments.length > 0 && sortedDepartments[0].publications && sortedDepartments[0].publications.length > 0) {
      const crmLevel1 = sortedDepartments[0].publications[0].crm_level_1;
      console.log('DEBUG: CRM Level 1:', crmLevel1);
      if (crmLevel1) {
        const verticalSpacing = 0.015; // Same spacing as departments
        const count = sortedDepartments.length;
        
        // Position south of the last department (which has highest publication count)
        // Last department is at index (count-1)
        const lastDeptLat = instLat - (verticalSpacing * (count - 1) / 2) + (verticalSpacing * (count - 1));
        const labelLat = lastDeptLat + verticalSpacing; // Add to go south (below the last dept)
        const labelLng = instLng + 0.027; // Slightly right
        
        const crmLabel = L.divIcon({
          html: `
            <div style="
              background-color: transparent;
              color: #000000;
              padding: 0;
              border-radius: 0;
              font-size: 14px;
              font-weight: 700;
              white-space: nowrap;
              font-family: Arial, sans-serif;
              box-shadow: none;
              border: none;
              z-index: 1000;
            ">
              ${crmLevel1}
            </div>
          `,
          className: 'crm-label',
          iconSize: [240, 20],
          iconAnchor: [0, 10],
        });
        
        const crmMarker = L.marker([labelLat, labelLng], {
          icon: crmLabel,
          zIndexOffset: 10500,
        }).addTo(map);
        
        departmentLabelsRef.current.push(crmMarker as any);
      }
    }
    
    // Stack departments vertically to the right
    const horizontalOffset = 0.04; // degrees, moves nodes to the right
    const verticalSpacing = 0.015; // degrees between each department row
    
    const count = sortedDepartments.length;
    
    sortedDepartments.forEach((dept: any, idx: number) => {
      // Position vertically stacked, offset to the right
      const deptLat = instLat - (verticalSpacing * (count - 1) / 2) + (verticalSpacing * idx);
      const deptLng = instLng + horizontalOffset;
      
      const pubCount = dept.publications.length;
      const deptName = dept.name;
      
      // Create circle with count + label with dept name
      const circleRadius = 20; // 40px diameter
      const minRectWidth = 250; // Minimum width for text box
      const overlapOffset = -10; // Negative value makes box overlap the circle
      const totalWidth = circleRadius * 2 + minRectWidth + overlapOffset;
      
      const deptIcon = L.divIcon({
        html: `
          <div style="display: flex; align-items: center; gap: 0; margin: 0; padding: 0; position: relative;">
            <div style="background: ${datasetFill(dept.publications)}; width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; border: ${ringStyle(dept.publications, cardActions)}; box-sizing: border-box; color: #000; text-shadow: 0 0 3px #fff, 0 0 3px #fff; font-weight: bold; font-size: 14px; box-shadow: 0 2px 4px rgba(0,0,0,0.3); font-family: Arial, sans-serif; flex-shrink: 0; z-index: 2;">${pubCount}</div>
            <div style="background-color: white; padding: 6px 14px; border-radius: 8px; color: black; font-weight: normal; font-size: 12px; box-shadow: 0 2px 4px rgba(0,0,0,0.2); font-family: Arial, sans-serif; white-space: nowrap; margin-left: ${overlapOffset}px; z-index: 1;">${deptName}</div>
          </div>
        `,
        className: 'dept-marker',
        iconSize: [totalWidth, 50],
        iconAnchor: [circleRadius, 25], // Anchor on left circle
      });
      
      const deptMarker = L.marker([deptLat, deptLng], {
        icon: deptIcon,
        zIndexOffset: 10000,
      }).addTo(map);
      
      // Add click handler to department marker
      const markerElement = deptMarker.getElement();
      if (markerElement) {
        markerElement.addEventListener('click', () => {
          onDepartmentClick(dept);
        });
        markerElement.style.cursor = 'pointer';
      }
      
      deptMarker.bindTooltip(`${dept.name}: ${pubCount} publications`, {
        permanent: false,
        direction: 'right',
        offset: [10, 0],
      });
      
      departmentMarkersRef.current.push(deptMarker as any);
    });
  }, [selectedInstitution, cardActions, onDepartmentClick]);

  return (
    <div 
      ref={containerRef}
      style={{
        width: '100%',
        height: '100%',
        margin: 0,
        padding: 0,
      }}
    />
  );
};

export default BeneluxMap;

