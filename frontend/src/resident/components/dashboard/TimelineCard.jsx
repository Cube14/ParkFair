import { Link, useOutletContext } from "react-router-dom";
import { getThemeClasses } from "../../../utils/theme";
import { useTheme } from "../../../context/theme";
import { useResidentAllocations } from "../../services/residentAllocations";

const format = value => value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) : "";

function Entries({ title, rows, empty }) {
  const { theme } = useTheme();
  const styles = getThemeClasses(theme);
  return <section className={`rounded-3xl border p-5 ${styles.glassCard}`}>
    <h3 className="text-lg font-semibold">{title}</h3>
    {!rows.length && <p className={styles.muted}>{empty}</p>}
    <ul className="mt-2 divide-y divide-zinc-500/20">{rows.map(row => <li key={row.publication?.id ?? row.cycle.id}
      className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div>
        <p>{row.cycle.name}</p>
        <p className={`text-sm ${styles.muted}`}>{format(row.cycle.startDate)} – {format(row.cycle.endDate)}
          {row.vehicle.number && ` · ${row.vehicle.number}`}</p>
      </div>
      <strong>{row.parking.slot ?? "Address unavailable"}</strong>
    </li>)}</ul>
  </section>;
}

export default function TimelineCard({ full = false }) {
  const schedule = useOutletContext();
  return full ? <FullTimeline /> : <TimelineView schedule={schedule} />;
}

function FullTimeline() {
  const schedule = useResidentAllocations(true);
  return <TimelineView schedule={schedule} full />;
}

function TimelineView({ schedule: { data, error, retry }, full = false }) {
  return <div className="space-y-4">
    {full ? <h1 className="text-4xl font-bold">Parking schedule and history</h1> :
      <Link className="block text-xl font-semibold underline" to="/resident/schedule">Parking schedule and history</Link>}
    {error && <p role="alert">Could not load parking allocations. <button className="underline" onClick={retry}>Retry</button></p>}
    {!data && !error && <p>Loading parking allocations…</p>}
    {data && <>
      {full && <Entries title="Current allocation" rows={data.current ? [data.current] : []} empty="No current allocation." />}
      <Entries title={full ? "Upcoming allocations" : "Next allocation"}
        rows={full ? data.upcoming : data.next ? [data.next] : []} empty="No upcoming allocation has been published." />
      {full && <Entries title="Allocation history" rows={data.history} empty="No completed allocations yet." />}
    </>}
  </div>;
}
