import { Link, useOutletContext } from "react-router-dom";
import SiddhaPlan from "../../components/SiddhaPlan";
import { useTheme } from "../../context/theme";
import { getThemeClasses } from "../../utils/theme";

function ParkingStatus() {
  const { theme } = useTheme();
  const styles = getThemeClasses(theme);
  const { data, error, retry } = useOutletContext();
  const current = data?.current;
  const upcoming = data?.next;
  return <div className="space-y-5">
    <h1 className="text-4xl font-bold">Parking</h1>
    {error && <p role="alert">Could not load parking. <button className="underline" onClick={retry}>Retry</button></p>}
    {!data && !error && <p>Loading your parking…</p>}
    {data && <>
      <section className={`space-y-2 rounded-3xl border p-5 ${styles.glassCard}`}>
        <h2 className="text-lg font-semibold">Current allocation</h2>
        {current ? <>
          <strong className="block text-3xl">{current.parking.slot ?? "Address unavailable"}</strong>
          <p>{current.cycle.name} · {current.parking.type === "OUTSIDE" ? "Outdoor" : "Covered"}</p>
        </> : <p>No current allocation.</p>}
        <p className={styles.muted}>{upcoming ? `Next allocation · ${upcoming.parking.slot}` : "No upcoming allocation has been published."}</p>
        <Link className="underline" to="/resident/schedule">Schedule and history</Link>
      </section>
      {(current?.parking.physicalSlot || upcoming?.parking.physicalSlot) &&
        <section className={`space-y-3 rounded-3xl border p-5 ${styles.glassCard}`}>
          <h2 className="text-xl font-semibold">Siddha-A parking plan</h2>
          <SiddhaPlan assigned={current?.parking.slot} />
        </section>}
    </>}
  </div>;
}

export default ParkingStatus;
