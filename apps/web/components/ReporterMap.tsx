"use client";

import { useMemo } from "react";
import type { IndexerReporter } from "@plimsoll/sdk";
import {
  MAP_HEIGHT,
  MAP_WIDTH,
  groupReportersByCountry,
  projectToMap,
  type CountryGroup,
} from "@/lib/reporter-map";

const ROLE_LABELS: Record<IndexerReporter["role"], [string, string]> = {
  auditor: ["auditor", "auditors"],
  transcriber: ["transcriber", "transcribers"],
  supply_poster: ["supply poster", "supply posters"],
};

function roleSummary(group: CountryGroup): string {
  const parts: string[] = [];
  for (const [role, labels] of Object.entries(ROLE_LABELS) as [
    IndexerReporter["role"],
    [string, string],
  ][]) {
    const count = group.roles[role];
    if (!count) continue;
    parts.push(`${count} ${count === 1 ? labels[0] : labels[1]}`);
  }
  return parts.join(" · ");
}

/**
 * Geographic distribution of registered reporters, by the optional country
 * field in the indexer's reporter registry. Countries with a known centroid
 * get a marker on the world grid; every country is also listed in text.
 */
export function ReporterMap({ reporters }: { reporters: readonly IndexerReporter[] }) {
  const { groups, unlocated } = useMemo(() => groupReportersByCountry(reporters), [reporters]);
  const plotted = groups.filter(
    (group) => group.latitude !== undefined && group.longitude !== undefined,
  );
  const maxCount = plotted.reduce((max, group) => Math.max(max, group.count), 0);
  const locatedCount = groups.reduce((sum, group) => sum + group.count, 0);

  if (groups.length === 0) {
    return (
      <section className="card mt" aria-labelledby="reporter-map-heading">
        <h2 id="reporter-map-heading" style={{ marginTop: 0 }}>
          Geographic distribution
        </h2>
        <p className="notice notice-info" style={{ margin: 0 }}>
          No reporter has published a country yet. The map fills in when the reporter registry
          includes a <code>country</code> for an entry.
        </p>
      </section>
    );
  }

  const summary = `${locatedCount} reporter${locatedCount === 1 ? "" : "s"} across ${groups.length} ${
    groups.length === 1 ? "country" : "countries or labels"
  }${unlocated.length > 0 ? `; ${unlocated.length} with no country published` : ""}.`;

  return (
    <section className="card mt" aria-labelledby="reporter-map-heading">
      <div className="spread">
        <h2 id="reporter-map-heading" style={{ margin: 0 }}>
          Geographic distribution
        </h2>
        <span className="sub">{summary}</span>
      </div>
      <p className="sub">
        Counts come from the country each reporter publishes in the registry. Markers show where
        those countries are; size grows with the number of reporters.
      </p>

      <div className="reporter-map">
        <svg
          className="reporter-map-svg"
          viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
          role="img"
          aria-labelledby="reporter-map-svg-title reporter-map-svg-desc"
        >
          <title id="reporter-map-svg-title">Reporter distribution by country</title>
          <desc id="reporter-map-svg-desc">{summary}</desc>
          <rect
            className="reporter-map-bg"
            x="0"
            y="0"
            width={MAP_WIDTH}
            height={MAP_HEIGHT}
            rx="8"
          />
          {[-120, -60, 0, 60, 120].map((lon) => {
            const { x } = projectToMap(0, lon);
            return (
              <line
                key={`lon-${lon}`}
                className="reporter-map-grid"
                x1={x}
                y1={0}
                x2={x}
                y2={MAP_HEIGHT}
              />
            );
          })}
          {[-45, 0, 45].map((lat) => {
            const { y } = projectToMap(lat, 0);
            return (
              <line
                key={`lat-${lat}`}
                className="reporter-map-grid"
                x1={0}
                y1={y}
                x2={MAP_WIDTH}
                y2={y}
              />
            );
          })}
          <line
            className="reporter-map-equator"
            x1={0}
            y1={projectToMap(0, 0).y}
            x2={MAP_WIDTH}
            y2={projectToMap(0, 0).y}
          />
          {plotted.map((group) => {
            const { x, y } = projectToMap(group.latitude!, group.longitude!, MAP_WIDTH, MAP_HEIGHT);
            const radius = 5 + Math.sqrt(group.count / Math.max(1, maxCount)) * 9;
            return (
              <g key={group.key} className="reporter-map-marker-group">
                <circle
                  className="reporter-map-marker"
                  cx={x}
                  cy={y}
                  r={radius}
                  tabIndex={0}
                  aria-label={`${group.name}: ${group.count} reporter${group.count === 1 ? "" : "s"}`}
                >
                  <title>{`${group.name}: ${group.count} reporter${group.count === 1 ? "" : "s"}`}</title>
                </circle>
              </g>
            );
          })}
        </svg>
      </div>

      <ul className="reporter-locations" aria-label="Reporters by country">
        {groups.map((group) => {
          const detail = roleSummary(group);
          return (
            <li key={group.key} className="reporter-location">
              <span className="reporter-location-name">{group.name}</span>
              <span className="pill pill-unknown">
                {group.count} {group.count === 1 ? "reporter" : "reporters"}
              </span>
              {detail ? <span className="sub">{detail}</span> : null}
            </li>
          );
        })}
      </ul>

      {unlocated.length > 0 ? (
        <p className="sub" style={{ marginBottom: 0 }}>
          {unlocated.length} reporter{unlocated.length === 1 ? " has" : "s have"} no country
          published.
        </p>
      ) : null}
    </section>
  );
}
