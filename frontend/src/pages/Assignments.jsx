import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { positionConflict, positionDetail } from "../../../mobile/src/parkingCompatibility";
import ActionButton from "../components/ui/ActionButton";
import PageHeader from "../components/ui/PageHeader";
import { useTheme } from "../context/theme";
import api from "../services/api";
import { allocationApi, mergeReview } from "../services/allocationService";
import { getThemeClasses } from "../utils/theme";

const columns = { flatNumber: "Flat", vehicleNumber: "Vehicle", slotNumber: "Parking address", notes: "Notes" };
const emptyRow = { flatNumber: "", vehicleNumber: "", slotNumber: "", notes: "" };
const message = error => error.response?.data?.message ?? "The request did not complete. Try again.";
const date = value => value?.slice(0, 10);

export default function Assignments() {
  const { theme } = useTheme();
  const style = getThemeClasses(theme);
  const [catalog, setCatalog] = useState(null);
  const [cycleId, setCycleId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const get = path => api.get(path, { signal: controller.signal }).then(({ data }) => data);
    Promise.all(["/cycles", "/flats", "/vehicles", "/slots"].map(get)).then(([cycles, flats, vehicles, slots]) => {
      setCatalog({ cycles: cycles.data, flats, vehicles: vehicles.data, slots: slots.data });
      setCycleId(cycles.data.find(cycle => cycle.status === "ACTIVE")?._id ?? cycles.data[0]?._id ?? "");
    }).catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, []);
  const cycle = catalog?.cycles.find(cycle => cycle._id === cycleId);
  const input = `w-full rounded-xl border px-3 py-2 ${style.input}`;
  return <div className="space-y-5">
    <PageHeader title="Allocation workspace" subtitle="Review, publish and activate a numbered parking chart." />
    {error && <p role="alert">{error}</p>}
    {!catalog && !error && <p>Loading allocation inventory…</p>}
    {catalog && <div className="flex flex-wrap items-end gap-4">
      <label className="grid min-w-64 gap-2">Parking cycle
        <select className={input} value={cycleId} onChange={event => setCycleId(event.target.value)}>
          {!catalog.cycles.length && <option value="">No parking cycles</option>}
          {catalog.cycles.map(item => <option key={item._id} value={item._id}>{item.cycleName} · {item.status}</option>)}
        </select>
      </label>
      <Link className="mb-2 underline" to="/cycles">Manage cycles</Link>
      <Link className="mb-2 underline" to="/layout">View parking inventory</Link>
    </div>}
    {cycle && <CycleChart key={cycleId} cycle={cycle} catalog={catalog} style={style} input={input} />}
  </div>;
}

function CycleChart({ cycle, catalog, style, input }) {
  const [listing, setListing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [effective, setEffective] = useState(cycle.activePublicationId ?? "");
  const [publicationId, setPublicationId] = useState("");
  const [publication, setPublication] = useState(null);
  const [legacyRows, setLegacyRows] = useState(null);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [exclusion, setExclusion] = useState({ flatNumber: "", reason: "" });
  const [refresh, setRefresh] = useState(0);
  const panel = `space-y-4 rounded-3xl border p-5 ${style.card}`;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([allocationApi.drafts(cycle._id, controller.signal), allocationApi.publications(cycle._id, controller.signal)])
      .then(([{ drafts }, { publications }]) => {
        setListing({ drafts, publications });
        setPublicationId(current => current || publications[0]?._id || "");
      }).catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [cycle._id, refresh]);

  useEffect(() => {
    if (!publicationId) return;
    const controller = new AbortController();
    allocationApi.publication(cycle._id, publicationId, controller.signal).then(setPublication)
      .catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [cycle._id, publicationId]);

  const legacy = listing?.publications.length === 0;
  useEffect(() => {
    if (!legacy) return;
    const controller = new AbortController();
    api.get("/assignments", { signal: controller.signal }).then(({ data }) => {
      setLegacyRows(data.data.flatMap(row => {
        const slotNumber = row.slotNumber ?? row.slotId?.slotNumber;
        if (row.cycleId?._id !== cycle._id || slotNumber === "OUT-5") return [];
        return [{ _id: row._id, slotNumber, flatNumber:row.flatNumber ?? row.flatId?.flatNumber,
          vehicleNumber:row.vehicleNumber ?? row.vehicleId?.vehicleNumber }];
      }));
    }).catch(error => { if (!controller.signal.aborted) setError(message(error)); });
    return () => controller.abort();
  }, [cycle._id, legacy]);

  const id = draft?.draft._id;
  const revision = draft?.draft.revision;
  const status = draft?.draft.status;
  const rows = draft?.version?.rows ?? [];
  const exclusions = draft?.version?.exclusions ?? [];
  const issues = draft?.issues ?? draft?.draft.issues ?? [];
  const editable = ["DRAFT", "VALIDATED", "APPROVED"].includes(status);
  const displayedPublication = publication?.publication?._id === publicationId ? publication : null;
  const refreshListing = () => setRefresh(count => count + 1);

  async function run(operation, done) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      if (done) setNotice(done);
    } catch (error) {
      setError(message(error));
      if (error.response?.status === 409 && id) {
        const latest = await allocationApi.open(id).catch(() => null);
        if (latest) {
          if (latest.draft.revision !== revision) setEditing(null);
          setDraft(latest);
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const changed = async (nextRows, nextExclusions = exclusions) => {
    setDraft(await allocationApi.edit(id, revision, nextRows, nextExclusions));
    setEditing(null);
    refreshListing();
  };

  const openDraft = next => run(async () => {
    setDraft(next ? await allocationApi.open(next) : null);
    setEditing(null);
    setFilter("");
    setExclusion({ flatNumber: "", reason: "" });
  });

  function review(action) {
    void run(async () => {
      setDraft(mergeReview(draft, await allocationApi.review(id, revision, action)));
      refreshListing();
    });
  }

  function publish() {
    if (!window.confirm(`Publish revision ${revision} of ${cycle.cycleName}?`)) return;
    void run(async () => {
      const result = await allocationApi.publish(id, revision, crypto.randomUUID());
      setDraft(await allocationApi.open(id));
      setPublicationId(result.publication._id);
      refreshListing();
    }, "Published. Activate the latest publication when the cycle is effective.");
  }

  function activate() {
    if (!window.confirm(`Activate publication ${displayedPublication.publication.sequence} for ${cycle.cycleName}?`)) return;
    void run(async () => {
      const result = await allocationApi.activate(cycle._id, publicationId);
      setEffective(result.data.activePublicationId);
      refreshListing();
    }, "Publication activated.");
  }

  const textFor = number => issues.filter(issue => issue.row === number);
  const globalIssues = issues.filter(issue => !rows.some(row => row.row === issue.row));
  return <>
    <p className={style.muted}>{date(cycle.startDate)} – {date(cycle.endDate)} · {cycle.status}</p>
    {error && <p className="rounded-xl border border-red-500/40 p-3" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!listing && !error && <p>Loading drafts and publications…</p>}
    {!listing && error && <ActionButton variant="secondary" onClick={refreshListing}>Retry</ActionButton>}
    {listing && <section className={panel}>
      <h2 className="text-xl font-semibold">Drafts</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-52 gap-2">Open draft
          <select className={input} value={id ?? ""} disabled={busy} onChange={event => void openDraft(event.target.value)}>
            <option value="">Choose a draft</option>
            {listing.drafts.map((item, index) => <option key={item._id} value={item._id}>
              Draft {listing.drafts.length - index} · Revision {item.revision} · {item.status}
            </option>)}
          </select>
        </label>
        {cycle.status !== "COMPLETED" && <>
          <ActionButton disabled={busy} onClick={() => void run(async () => {
            setDraft(await allocationApi.create(cycle._id, false));
            setEditing(null);
            refreshListing();
          })}>New draft</ActionButton>
          <ActionButton variant="secondary" disabled={busy} onClick={() => void run(async () => {
            setDraft(await allocationApi.create(cycle._id, true));
            setEditing(null);
            refreshListing();
          })}>Draft from visible chart</ActionButton>
        </>}
      </div>
    </section>}
    {draft && <section className={panel}>
      <h2 className="text-xl font-semibold">Revision {revision} · {status}</h2>
      {editable && <ImportChart key={id + ":" + revision} id={id} revision={revision} input={input} busy={busy} run={run}
        onImport={next => { setDraft(next); setEditing(null); refreshListing(); }} />}
      {draft.coverage && <p>{draft.coverage.totalAssignedFlats} of {draft.coverage.totalEligibleFlats} eligible flats assigned
        {Object.entries(draft.coverage.capacity).map(([area, count]) =>
          <span key={area}> · {area === "INSIDE" ? "Covered" : "Outdoor"} {count.occupied}/{count.total} effective</span>)}
      </p>}
      {!!globalIssues.length && <ul className="list-disc pl-6">{globalIssues.map((issue, index) =>
        <li key={index}>{issue.row ? `Row ${issue.row} · ` : ""}{issue.message}</li>)}</ul>}
      <div className="flex flex-wrap gap-3">
        <label className="flex-1"><span className="sr-only">Search chart rows</span>
          <input className={input} placeholder="Search flats, parking addresses or vehicles" value={filter} onChange={event => setFilter(event.target.value)} />
        </label>
        {editable && <ActionButton variant="secondary" disabled={busy} onClick={() => setEditing(-1)}>Add row</ActionButton>}
      </div>
      {editing !== null && <RowEditor key={editing} initial={rows[editing] ?? emptyRow} rowNumber={rows[editing]?.row}
        catalog={catalog} input={input} busy={busy} claims={rows.filter((_, index) => index !== editing).map(row => row.slotNumber)}
        onCancel={() => setEditing(null)} onSave={row => void run(() => changed(editing < 0 ? [...rows, row] :
          rows.map((item, index) => index === editing ? row : item)), "Draft correction saved.")}
        onRemove={editing < 0 ? undefined : () => {
          if (window.confirm("Remove this row from the draft?")) void run(() => changed(rows.filter((_, index) => index !== editing)));
        }} />}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead><tr>{["Row", "Flat", "Vehicle", "Parking address", "Validation"].map(title =>
            <th className="px-3 py-2" scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, index) => ({ row, index })).filter(({ row }) =>
              [row.flatNumber, row.vehicleNumber, row.slotNumber].join(" ").toLowerCase().includes(filter.trim().toLowerCase()))
              .map(({ row, index }) => <tr key={row.row} className={`border-t ${style.tableRow}`}>
                <td className="p-3">{row.row}</td><td className="p-3">{row.flatNumber || "—"}</td>
                <td className="p-3">{row.vehicleNumber || "—"}</td><td className="p-3 font-semibold">{row.slotNumber || "—"}</td>
                <td className="space-y-2 p-3">
                  {textFor(row.row).map((issue, i) => <p key={i}>{issue.message}</p>)}
                  {editable && <ActionButton variant="secondary" disabled={busy} onClick={() => setEditing(index)}>
                    {textFor(row.row).length ? "Correct" : "Edit"} row {row.row}
                  </ActionButton>}
                </td>
              </tr>)}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>Import a parking chart or add a row.</p>}
      {editable && <details>
        <summary className="cursor-pointer">Coverage exclusions</summary>
        <ul className="mt-3 space-y-2">{exclusions.map(item => <li className="flex items-center gap-3" key={item.flatNumber}>
          <span>Flat {item.flatNumber} · {item.reason}</span>
          <ActionButton variant="secondary" disabled={busy} onClick={() => void run(() => changed(rows, exclusions.filter(entry => entry !== item)))}>Remove</ActionButton>
        </li>)}</ul>
        <form className="mt-3 grid gap-3 sm:grid-cols-3" onSubmit={event => {
          event.preventDefault();
          void run(async () => {
            await changed(rows, [...exclusions, { flatNumber: exclusion.flatNumber, reason: exclusion.reason.trim() }]);
            setExclusion({ flatNumber: "", reason: "" });
          });
        }}>
          <label>Flat to exclude<select className={input} required value={exclusion.flatNumber} onChange={event => setExclusion({ ...exclusion, flatNumber: event.target.value })}>
            <option value="">Choose a flat</option>
            {catalog.flats.filter(flat => flat.isActive !== false && !rows.some(row => row.flatNumber === flat.flatNumber) &&
              !exclusions.some(item => item.flatNumber === flat.flatNumber)).map(flat =>
              <option key={flat._id} value={flat.flatNumber}>{flat.flatNumber}</option>)}
          </select></label>
          <label>Reason<input className={input} required maxLength={500} value={exclusion.reason} onChange={event => setExclusion({ ...exclusion, reason: event.target.value })} /></label>
          <ActionButton className="self-end" type="submit" disabled={busy || !exclusion.reason.trim()}>Save exclusion</ActionButton>
        </form>
      </details>}
      <div className="flex flex-wrap gap-3">
        {editable && <ActionButton variant="secondary" disabled={busy || status === "APPROVED"} onClick={() => review("validate")}>Validate revision</ActionButton>}
        {editable && <ActionButton variant="secondary" disabled={busy || status !== "VALIDATED"} onClick={() => review("approve")}>Approve revision</ActionButton>}
        {editable && <ActionButton disabled={busy || status !== "APPROVED"} onClick={publish}>Publish revision</ActionButton>}
      </div>
    </section>}
    {listing?.publications.length > 0 && <section className={panel}>
      <h2 className="text-xl font-semibold">Published parking addresses</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-2">Publication
          <select className={input} value={publicationId} disabled={busy} onChange={event => setPublicationId(event.target.value)}>
            {listing.publications.map(item => <option value={item._id} key={item._id}>
              Publication {item.sequence} · {item._id === effective ? "Effective" : item.activatedAt ? "Previously activated" : "Awaiting activation"}
            </option>)}
          </select>
        </label>
        {cycle.status !== "COMPLETED" && <ActionButton disabled={busy || !displayedPublication || publicationId === effective ||
          publicationId !== listing.publications[0]._id} onClick={activate}>Activate publication</ActionButton>}
      </div>
      {displayedPublication && <AddressTable rows={displayedPublication.assignments} style={style} />}
    </section>}
    {legacy && !!legacyRows?.length && <section className={panel}>
      <h2 className="text-xl font-semibold">Existing parking records</h2>
      <AddressTable rows={legacyRows} style={style} />
    </section>}
  </>;
}

function AddressTable({ rows, style }) {
  return <div className="overflow-x-auto"><table className="w-full text-left">
    <thead><tr>{["Flat", "Vehicle", "Parking address"].map(title => <th key={title} scope="col" className="p-3">{title}</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr className={`border-t ${style.tableRow}`} key={row._id}>
      <td className="p-3">{row.flatNumber}</td><td className="p-3">{row.vehicleNumber}</td><td className="p-3 font-semibold">{row.slotNumber}</td>
    </tr>)}</tbody>
  </table></div>;
}

function ImportChart({ id, revision, input, busy, run, onImport }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [mapping, setMapping] = useState({});
  const [checkedMapping, setCheckedMapping] = useState(undefined);
  return <div className="space-y-3">
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-2">Import CSV or XLSX
        <input className={input} type="file" accept=".csv,.xlsx" disabled={busy}
          onChange={event => { setFile(event.target.files[0]); setPreview(null); setMapping({}); setCheckedMapping(undefined); }} />
      </label>
      <ActionButton variant="secondary" disabled={!file || busy} onClick={() => void run(async () => {
        setPreview(await allocationApi.preview(id, file));
      })}>Preview file</ActionButton>
    </div>
    {preview && <>
      <p>{preview.dataRows} rows · {preview.importIssues.length} import notes</p>
      {!!preview.importIssues.length && <ul className="list-disc pl-6">{preview.importIssues.map((issue, index) =>
        <li key={index}>Row {issue.row ?? "—"} · {issue.message}</li>)}</ul>}
      <details>
        <summary className="cursor-pointer">Column mapping</summary>
        <div className="my-3 grid gap-3 sm:grid-cols-2">
          {Object.entries(columns).map(([field, title]) => <label key={field}>{title}
            <select className={input} value={mapping[field] ?? preview.columns.find(item => item.mapped === field)?.column ?? ""}
              onChange={event => {
                setMapping({ ...mapping, [field]: event.target.value });
                setCheckedMapping(undefined);
              }}>
              <option value="">Unmapped</option>
              {preview.columns.map(item => <option key={item.column} value={item.column}>{item.column} · {item.label}</option>)}
            </select>
          </label>)}
        </div>
        <ActionButton variant="secondary" disabled={busy || !Object.keys(mapping).length} onClick={() => void run(async () => {
          const selected = Object.fromEntries(Object.keys(columns).flatMap(field => {
            const index = mapping[field] ?? preview.columns.find(item => item.mapped === field)?.column;
            return index ? [[field, Number(index)]] : [];
          }));
          setPreview(await allocationApi.preview(id, file, selected));
          setMapping({});
          setCheckedMapping(selected);
        })}>Check mapping</ActionButton>
      </details>
      <ActionButton disabled={busy || !!Object.keys(mapping).length} onClick={() => {
        if (!window.confirm("Replace the rows in this draft with the uploaded chart?")) return;
        void run(async () => onImport(await allocationApi.upload(id, revision, file, checkedMapping)), "Chart imported. Review validation before publishing.");
      }}>Import into draft</ActionButton>
    </>}
  </div>;
}

function RowEditor({ initial, rowNumber, catalog, input, busy, claims, onCancel, onSave, onRemove }) {
  const [row, setRow] = useState(initial);
  const eligible = catalog.flats.filter(item => item.isActive !== false && (!item.account?.exists || item.account.isActive));
  const vehicles = catalog.vehicles.filter(item => item.isActive !== false && item.flatId?.flatNumber === row.flatNumber);
  const chosen = row.vehicleNumber ? vehicles.find(item => item.vehicleNumber === row.vehicleNumber) :
    vehicles.length === 1 ? vehicles[0] : undefined;
  const size = chosen?.vehicleType === "CAR" ? chosen.size ?? null : null;
  const change = (field, value) => setRow({ ...row, [field]: value, ...(field === "flatNumber" && { vehicleNumber: "" }) });
  const slot = catalog.slots.find(item => item.slotNumber === row.slotNumber);
  const conflict = slot && positionConflict(slot, size, claims);
  return <form className="space-y-4 rounded-xl border border-zinc-500/30 p-4" onSubmit={event => {
    event.preventDefault();
    onSave(row);
  }}>
    <h3 className="font-semibold">{rowNumber ? `Correct row ${rowNumber}` : "New allocation row"}</h3>
    <div className="grid gap-3 md:grid-cols-2">
      <label>Registered flat<select className={input} required value={row.flatNumber} onChange={event => change("flatNumber", event.target.value)}>
        <option value="">Choose a flat</option>
        {row.flatNumber && !eligible.some(item => item.flatNumber === row.flatNumber) && <option disabled value={row.flatNumber}>{row.flatNumber} · unavailable</option>}
        {eligible.map(item => <option key={item._id} value={item.flatNumber}>{item.flatNumber}</option>)}
      </select></label>
      <label>Registered vehicle<select className={input} value={row.vehicleNumber} onChange={event => change("vehicleNumber", event.target.value)}>
        <option value="">{vehicles.length === 1 ? `Use ${vehicles[0].vehicleNumber}` : "Choose a vehicle"}</option>
        {row.vehicleNumber && !vehicles.some(item => item.vehicleNumber === row.vehicleNumber) && <option disabled value={row.vehicleNumber}>{row.vehicleNumber} · unavailable</option>}
        {vehicles.map(item => <option key={item._id} value={item.vehicleNumber}>{item.vehicleNumber} · {item.size ?? item.vehicleType}</option>)}
      </select></label>
      <label>Parking address<select className={input} required value={row.slotNumber} onChange={event => change("slotNumber", event.target.value)}>
        <option value="">Choose a parking address</option>
        {row.slotNumber && !slot && <option disabled value={row.slotNumber}>{row.slotNumber} · unavailable</option>}
        {catalog.slots.filter(item => item.isActive !== false).map(item => {
          const issue = positionConflict(item, size, claims);
          return <option key={item._id} value={item.slotNumber} disabled={!!issue}>
            {item.slotNumber}{(issue || item.position) && ` · ${issue ?? positionDetail(item.position)}`}
          </option>;
        })}
      </select></label>
      <label>Notes<input className={input} maxLength={500} value={row.notes} onChange={event => change("notes", event.target.value)} /></label>
    </div>
    {conflict && <p role="status">{conflict}</p>}
    <div className="flex flex-wrap gap-3">
      <ActionButton type="submit" disabled={busy || !slot || !chosen || !!conflict || !eligible.some(item => item.flatNumber === row.flatNumber)}>Save correction</ActionButton>
      <ActionButton variant="secondary" onClick={onCancel} disabled={busy}>Cancel</ActionButton>
      {onRemove && <ActionButton variant="danger" onClick={onRemove} disabled={busy}>Remove row</ActionButton>}
    </div>
  </form>;
}
