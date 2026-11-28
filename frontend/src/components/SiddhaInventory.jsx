import { useState } from "react";
import SiddhaPlan from "./SiddhaPlan";
import { positionDetail } from "../../../mobile/src/parkingCompatibility";
import ActionButton from "./ui/ActionButton";
import api from "../services/api";

export default function SiddhaInventory({ slots, totals, style, selector }) {
  const [test, setTest] = useState(null);
  const [checking, setChecking] = useState(false);
  const [testError, setTestError] = useState(false);
  async function toggleTest() {
    if (test) { setTest(null); return; }
    setChecking(true);
    setTestError(false);
    try {
      const { data } = await api.get("/slots", { params: { context: "testing" } });
      setTest(data.data);
    } catch { setTestError(true); }
    finally { setChecking(false); }
  }
  const physical = new Map();
  for (const address of slots) {
    const name = address.physicalSlotNumber;
    const addresses = physical.get(name) ?? [];
    addresses.push(address);
    physical.set(name, addresses);
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-3xl font-bold">Siddha-A parking inventory</h1>
        <p className={style.muted}>Eight covered physical slots and four outdoor bays</p></div>
      {selector}
    </div>
    {totals && <p className={`rounded-xl border p-4 ${style.card}`}>
      <strong>{totals.effective} effective · {totals.maximum} maximum</strong> · {totals.occupied} assigned · {totals.effective - totals.occupied} available
    </p>}
    <ActionButton variant="secondary" disabled={checking} onClick={() => void toggleTest()}>
      {test ? "Hide administrator test inventory" : "Show administrator test inventory"}
    </ActionButton>
    {testError && <p role="alert">Could not load the test inventory.</p>}
    {test && <section className={`rounded-xl border p-4 ${style.card}`}>
      <h2 className="font-semibold">Administrator test inventory</h2>
      {test.length ? test.map(item => <p key={item._id}>{item.slotNumber} · {positionDetail(item.position)}</p>) : <p>No test positions.</p>}
    </section>}
    <div className={`grid gap-6 rounded-3xl border p-5 xl:grid-cols-2 ${style.card}`}>
      <SiddhaPlan />
      <div>
        <h2 className="mb-3 text-xl font-semibold">Parking addresses</h2>
        <dl className="space-y-3">{[...physical].map(([name, addresses]) => <div className="border-b border-zinc-500/20 pb-2" key={name}>
          <dt className="font-semibold">{name} · {addresses[0].side === "OUTSIDE" ? "Outdoor" : "Covered"}</dt>
          {addresses.map(address => <dd key={address._id} className={`text-sm ${style.muted}`}>
            {address.slotNumber} · {positionDetail(address.position)}
          </dd>)}
        </div>)}</dl>
      </div>
    </div>
  </div>;
}
