import Link from "next/link";
import { ago, formatUnits, shortAddress } from "@plimsoll/sdk";
import { config, explorer } from "@/lib/config";
import type { AssetView } from "@/lib/data";
import { Gauge, StatusDot, StatusPill, TierPill, ratioText, statusOf } from "./ui";
import { ContextMenu } from "./ContextMenu";
import { CoverageSparkline, type SparklinePoint } from "./CoverageSparkline";
import { QuickActionsMenu } from "./QuickActionsMenu";

export interface AssetSelection {
  checked: boolean;
  /** True when the selection is full and this asset is not in it. */
  disabled: boolean;
  onToggle: () => void;
}

export function AssetCard({
  asset,
  now,
  selection,
  sparkline,
}: {
  asset: AssetView;
  now: number;
  selection?: AssetSelection;
  /** Recent coverage points shown as a compact trend line. */
  sparkline?: readonly SparklinePoint[];
}) {
  const c = asset.coverage;
  const status = statusOf(c?.bps, c?.reportAsOf, c?.supplyPostedAt, now);

  const card = (
    <ContextMenu
      ariaLabel={`Actions for ${asset.code}`}
      items={[
        {
          label: "View asset",
          onClick: () => {
            window.location.assign(
              `${config.basePath}/asset/?sac=${encodeURIComponent(asset.sac)}`,
            );
          },
        },
        {
          label: "Copy contract id",
          onClick: () => {
            void navigator.clipboard?.writeText(asset.sac);
          },
        },
        {
          label: "Open on explorer",
          onClick: () => {
            window.open(explorer.contract(asset.sac), "_blank", "noopener,noreferrer");
          },
        },
      ]}
    >
      <div className="card asset-card">
        <Link href={`/asset/?sac=${asset.sac}`} className="asset-card-link">
          <div className="asset-head">
            <div>
              <div className="asset-code">{asset.code}</div>
              <div className="sub mono">
                {asset.toml?.home_domain ?? shortAddress(asset.issuer, 6)}
              </div>
            </div>
          </div>
          <div>
            <div className="ratio">{ratioText(c?.bps)}</div>
            <div className="sub">of circulating supply backed</div>
          </div>
          {sparkline && sparkline.length > 1 ? (
            <div className="asset-card-trend">
              <CoverageSparkline
                points={sparkline}
                width={96}
                height={26}
                label={`${asset.code} coverage trend`}
              />
            </div>
          ) : null}
          <Gauge bps={c?.bps} status={status} />
          <div className="spread sub">
            <span>
              Supply {asset.supply ? formatUnits(asset.supply.amount, 7, 0) : "not posted"}
            </span>
            <span>{c ? `Report ${ago(now - c.reportAsOf)}` : "No reserve report"}</span>
          </div>
        </Link>
        <div className="asset-card-foot">
          {c ? <TierPill tier={c.tier} /> : null}
          <QuickActionsMenu
            sac={asset.sac}
            code={asset.code}
            style={{ marginLeft: "auto", zIndex: 2 }}
          />
        </div>
        <div className="asset-card-status">
          <StatusDot status={status} />
          <StatusPill status={status} />
        </div>
      </div>
    </ContextMenu>
  );

  if (!selection) return card;

  return (
    <div className="asset-slot" data-selected={selection.checked ? "true" : "false"}>
      <label className="asset-select">
        <input
          type="checkbox"
          checked={selection.checked}
          disabled={selection.disabled}
          onChange={selection.onToggle}
          aria-label={`Select ${asset.code} for comparison`}
        />
        <span>Compare</span>
      </label>
      {card}
    </div>
  );
}
