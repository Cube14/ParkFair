import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, BackHandler, Pressable, Text, TextInput, View } from 'react-native';
import { useSession } from '../../session';
import { useTheme } from '../../theme';
import { Display, EditorialFrame, Label, useDesignPreview, useEditorial } from '../../components/Editorial';
import { nextPlannedCycle, ParkingOffice, type OfficeBay, type OfficeCycle } from '../../components/ParkingOffice';
import { Action, Copy, Screen } from '../../components/Screen';
import type { AdminOccupancy } from '../../api';
import type { DraftResponse } from '../../parkingClient';
import { positionDetail, type ParkingAddress, type VehicleSize } from '../../parkingCompatibility';

const sections = { Flats: '/flats', Vehicles: '/vehicles', Inventory: '/slots', Cycles: '/cycles' };
type Section = keyof typeof sections;
type Entry = OfficeBay & ParkingAddress & Partial<OfficeCycle> & { _id: string; flatNumber?: string; ownerName?: string; wing?: string; floor?: number; email?: string; contactNumber?: string; size?: VehicleSize; vehicleType?: string; vehicleNumber?: string; vehicleCount?: number; flatId?: {_id:string;flatNumber:string}; account?: {exists:boolean;isActive:boolean;userId?:string;username?:string} };
type Directory = { data: Entry[]; domain?: 'SIDDHA_A' | null };
const flatFields = { ownerName:'', wing:'', floor:'', email:'', contactNumber:'' };
const fieldLabels = { ownerName:'Owner name', wing:'Wing', floor:'Floor', email:'Email', contactNumber:'Contact number' };
export default function Workspace() {
  const router = useRouter();
  const {enabled} = useDesignPreview();
  const { session, read, request, signOut } = useSession();
  const { colors } = useTheme();
  const c = useEditorial();
  const fieldStyle = { color: enabled ? c.ink : colors.text, backgroundColor: enabled ? c.stone : colors.surface, padding: 14, minHeight: 48 };
  const [section, setSection] = useState<Section>();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Entry>();
  const [details, setDetails] = useState(flatFields);
  const [flatSearch, setFlatSearch] = useState('');
  const [number, setNumber] = useState('');
  const [side, setSide] = useState('A');
  const [size, setSize] = useState<VehicleSize>();
  const [testing, setTesting] = useState(false);
  const [flat, setFlat] = useState('');
  const flats = useQuery({queryKey:['allocation-admin', session?.user.id,'flat-options'],enabled:section === 'Vehicles' && adding,
    queryFn:({signal})=>read<{data:Entry[]}>('/flats',signal)});
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resident, setResident] = useState<Entry>();
  const [password, setPassword] = useState('');
  const [settings, setSettings] = useState(false);
  const { appearance, setAppearance } = useTheme();
  const base = ['allocation-admin', session?.user.id];
  const overview = useQuery({ queryKey: [...base,'dashboard'], queryFn: ({signal}) => read<AdminOccupancy>('/dashboard', signal) });
  const officeCycles = useQuery({queryKey: [...base, 'cycles'], enabled,
    queryFn: ({signal}) => read<{data:OfficeCycle[]}>('/cycles', signal)});
  const officeBays = useQuery({queryKey: [...base, 'Inventory'], enabled:enabled || section === 'Vehicles',
    queryFn: ({signal}) => read<Directory>('/slots', signal)});
  const siddha = officeBays.data?.domain === 'SIDDHA_A';
  const testingBays = useQuery({queryKey:[...base,'inventory-testing'], enabled: section === 'Inventory' && testing,
    queryFn: ({signal}) => read<Directory>('/slots?context=testing', signal)});
  const planned = nextPlannedCycle(officeCycles.data?.data);
  const plannedDrafts = useQuery({queryKey: [...base, planned?._id, 'drafts'], enabled: enabled && !!planned && !planned.latestPublicationId,
    queryFn: ({signal}) => read<{drafts: DraftResponse['draft'][]}>('/allocation-drafts?cycleId=' + encodeURIComponent(planned!._id), signal)});
  const pendingDraft = plannedDrafts.data?.drafts.find(item => item.status !== 'CANCELLED');
  const review = useQuery({queryKey: [...base, 'parking-office-coverage', pendingDraft?._id, pendingDraft?.revision], enabled: enabled && !!pendingDraft,
    queryFn: ({signal}) => read<{revision: number; issues: NonNullable<DraftResponse['issues']>}>('/allocation-drafts/' + pendingDraft!._id + '/coverage', signal)});
  const directory = useQuery({ queryKey: [...base,section], enabled: !!section,
    queryFn: ({signal}) => read<Directory>(sections[section!], signal) });
  const listed = testing ? testingBays : directory;
  function open(value?:Section) { setSection(value); setSearch(''); setAdding(false); setEditing(undefined); setMessage(''); setNumber(''); setFlat(''); setSide('A'); setSize(undefined); setTesting(false); setResident(undefined); setPassword(''); setSettings(false); }
  function openEditor(entry?:Entry) {
    setEditing(entry);
    setNumber(entry?.flatNumber ?? entry?.vehicleNumber ?? '');
    setSize(entry?.size);
    setFlat(entry?.flatId?._id ?? '');
    setFlatSearch('');
    setDetails({
      ownerName:entry?.ownerName ?? '', wing:entry?.wing ?? '', floor:entry?.floor?.toString() ?? '',
      email:entry?.email ?? '', contactNumber:entry?.contactNumber ?? '',
    });
    setMessage('');
    setAdding(true);
  }
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (resident) { setResident(undefined); setPassword(''); return true; }
      if (adding) { setAdding(false); return true; }
      if (section || settings) { open(); return true; }
      return false;
    });
    return () => back.remove();
  }, [adding, busy, resident, section, settings]);
  async function saveRecord() {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    if (!section) {setBusy(false);return;}
    const body = section === 'Flats' ? {flatNumber:number.trim(),ownerName:details.ownerName.trim(),email:details.email.trim(),
      contactNumber:details.contactNumber.trim(),...(details.wing.trim() && {wing:details.wing.trim()}),
      ...(details.floor.trim() && {floor:Number(details.floor)})} : section === 'Vehicles' ?
      {vehicleNumber:number.trim(),flatId:flat,...(size && {size})} : {slotNumber:number.trim(),side,maxCapacity:1,displayOrder:(directory.data?.data.length ?? 0)+1};
    const path = sections[section] + (editing ? '/' + encodeURIComponent(editing._id) : '');
    try { await request(path,{method:editing ? 'PUT' : 'POST',body}); setAdding(false); setMessage('Saved.'); await Promise.all([directory.refetch(),overview.refetch()]); }
    catch(e) {setFailed(true); setMessage(e instanceof Error ? e.message : 'Could not save record.');}
    finally {setBusy(false);}
  }
  function updateResident(kind: 'password' | 'toggle') {
    if (!resident || busy) return;
    const accountId = resident.account?.userId;
    Alert.alert(kind === 'password' ? (accountId ? 'Reset resident password?' : 'Create resident account?') :
      resident.account?.isActive ? 'Disable resident account?' : 'Enable resident account?', 'Confirm the change for flat ' + resident.flatNumber + '.', [
      {text:'Cancel',style:'cancel'}, {text:'Confirm',onPress:() => {
        setBusy(true);
        setFailed(false);
        const path = accountId ? '/auth/resident/' + accountId + '/' + kind : '/auth/resident';
        const body = kind === 'toggle' ? undefined : accountId ? {password} : {password,flatId:resident._id};
        void request(path,{method:accountId?'PUT':'POST',body}).then(async () => {
          setPassword(''); setResident(undefined); setMessage('Resident account updated.'); await directory.refetch();
        }).catch(error => {
          setFailed(true);
          setMessage(error instanceof Error ? error.message : 'Could not update the account.');
        }).finally(() => setBusy(false));
      }},
    ]);
  }
  function toggleVehicle(entry: Entry) {
    const isActive = entry.isActive === false;
    Alert.alert(isActive ? 'Activate vehicle?' : 'Deactivate vehicle?', entry.vehicleNumber, [
      {text:'Cancel',style:'cancel'},
      {text:'Confirm',onPress:() => {
        setBusy(true);
        setFailed(false);
        void request('/vehicles/' + entry._id,{method:'PUT',body:{isActive}}).then(async () => {
          setMessage('Vehicle updated.');
          await directory.refetch();
        }).catch(error => {
          setFailed(true);
          setMessage(error instanceof Error ? error.message : 'Could not update vehicle.');
        }).finally(() => setBusy(false));
      }},
    ]);
  }
  if (enabled && !section && !settings) return <ParkingOffice data={overview.data?.data} pending={overview.isPending}
    cycles={officeCycles.data?.data} bays={officeBays.data?.data}
    pendingReview={review.data && pendingDraft ? {revision: review.data.revision, status: pendingDraft.status, issueCount: review.data.issues.length} : undefined}
    retry={overview.isError || officeCycles.isError || officeBays.isError ? () => { void Promise.all([overview.refetch(), officeCycles.refetch(), officeBays.refetch()]); } : undefined} navigate={open}
    onDossier={() => router.push('/allocations')} onSettings={() => setSettings(true)} />;
  const Frame = enabled ? EditorialFrame : Screen;
  const matching = listed.data?.data.filter(entry => [entry.flatNumber, entry.ownerName, entry.account?.username, entry.slotNumber, entry.vehicleNumber, entry.cycleName, entry.status, entry.flatId?.flatNumber]
    .some(value => value?.toLowerCase().includes(search.trim().toLowerCase())));
  const managedInventory = section === 'Inventory' && siddha && !testing;
  const groups = new Map<string,Entry[]>();
  if (managedInventory) for (const address of matching ?? []) {
    const physical = address.physicalSlotNumber ?? address.slotNumber ?? address._id;
    const addresses = groups.get(physical) ?? [];
    addresses.push(address);
    groups.set(physical,addresses);
  }
  const needsSize = section === 'Vehicles' && siddha && (!editing?.vehicleType || editing.vehicleType === 'CAR');
  return <Frame title={settings ? 'Office settings' : resident ? 'Resident account' : section ?? 'Parking office'} eyebrow="PARKING OFFICE">
    {settings ? <>
      <Copy>{session?.user.username}</Copy>
      <Copy>Appearance · {appearance}</Copy>
      {(['System','Light','Dark'] as const).map(choice => <Action key={choice} label={choice} disabled={appearance===choice} onPress={()=>setAppearance(choice)}/>)}
      <Action label="Back to overview" tone="quiet" onPress={()=>open()}/>
      <Action label="Sign out" onPress={()=>void signOut().catch(()=>setMessage('Sign-out failed.'))}/>
    </> : resident ? <>
      <Copy>Flat {resident.flatNumber}</Copy>
      <Copy>{resident.account?.exists ? `Sign-in · ${resident.account.username ?? resident.flatNumber}` : 'The flat number becomes the sign-in name.'}</Copy>
      {resident.account?.userId && <Action label={resident.account.isActive ? 'Disable account' : 'Enable account'}
        disabled={busy} onPress={()=>updateResident('toggle')}/>}
      <TextInput value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" accessibilityLabel="Resident password"
        placeholder="Resident password" placeholderTextColor={enabled ? c.muted : colors.secondary} style={fieldStyle}/>
      <Action label={resident.account?.userId ? 'Reset password' : 'Create resident account'} tone="primary"
        disabled={busy || password.length<8} onPress={()=>updateResident('password')}/>
      <Action label="Back to flats" tone="quiet" disabled={busy} onPress={()=>{setResident(undefined);setPassword('');}}/>
    </> : !section ? <>
      <View style={{padding:20,backgroundColor:colors.surface,gap:6}}>
        <Copy>{overview.data?.data.activeCycle ?? (overview.isPending ? 'Loading cycle…' : 'Current cycle')}</Copy>
        {overview.data && <><Text style={{fontFamily:'serif',fontSize:40,color:colors.text}}>{overview.data.data.activeCycleAssignments} / {overview.data.data.totalCapacity}</Text><Copy>Spaces assigned · {overview.data.data.availableCapacity} available</Copy></>}
        {overview.isError && <Action label="Retry overview" onPress={()=>void overview.refetch()}/>}
      </View>
      <Action label="Allocation workspace" tone="primary" onPress={()=>router.push('/allocations')}/>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:10}}>
        {(Object.keys(sections) as Section[]).map(name=><Pressable key={name} accessibilityRole="button" onPress={()=>open(name)}
          style={{width:'47%',padding:14,minHeight:62,borderBottomWidth:1,borderColor:colors.line}}>
          <Text style={{color:colors.text,fontSize:20}}>{name} ↗</Text></Pressable>)}
      </View>
      <Action label="Account and settings" tone="quiet" onPress={()=>setSettings(true)}/>
      <Action label="Sign out" tone="quiet" onPress={()=>void signOut().catch(()=>setMessage('Sign-out failed.'))}/>
    </> : <>
      <Action label="Back to overview" onPress={()=>open()} />
      {siddha && section === 'Inventory' && <Action label={testing ? 'Return to real inventory' : 'Administrator test inventory'}
        onPress={() => { setTesting(!testing); setSearch(''); }} />}
      {managedInventory && overview.data && <Copy>{overview.data.data.totalCapacity} effective · {overview.data.data.maximumCapacity} maximum · {overview.data.data.availableCapacity} available</Copy>}
      <TextInput accessibilityLabel="Search directory" placeholder="Search directory" placeholderTextColor={enabled ? c.muted : colors.secondary} value={search} onChangeText={setSearch} style={fieldStyle}/>
      {section !== 'Cycles' && (adding ? <>
        <Copy>{section === 'Inventory' ? 'New bay · capacity one' : section === 'Flats' ? 'Flat details' : 'Vehicle registration'}</Copy>
        <Copy>{section === 'Flats' ? 'Flat number' : section === 'Vehicles' ? 'Registration number' : 'Bay number'}</Copy>
        <TextInput accessibilityLabel={section === 'Flats' ? 'Flat number' : section === 'Vehicles' ? 'Registration number' : 'Bay number'}
          value={number} onChangeText={setNumber} autoCapitalize="characters" style={fieldStyle}/>
        {section === 'Flats' && (Object.keys(flatFields) as (keyof typeof flatFields)[]).map(key=><View key={key} style={{gap:4}}>
          <Copy>{fieldLabels[key]}</Copy>
          <TextInput accessibilityLabel={fieldLabels[key]} value={details[key]} onChangeText={value=>setDetails({...details,[key]:value})}
            keyboardType={key === 'floor' ? 'numbers-and-punctuation' : key === 'email' ? 'email-address' : key === 'contactNumber' ? 'phone-pad' : 'default'} style={fieldStyle}/>
        </View>)}
        {section === 'Inventory' && <View style={{flexDirection:'row', flexWrap:'wrap', gap:12}}>{['A','B','OUTSIDE'].map(value=><Action key={value} label={value === 'OUTSIDE' ? 'Outdoor' : 'Covered '+value} disabled={side===value} onPress={()=>setSide(value)}/>)}</View>}
        {section === 'Vehicles' && <>
          {needsSize && <>
            <Label>VEHICLE SIZE</Label>
            <Copy>Required for assignments. Small cars use tandem positions. Big cars use the whole flex slot. Both fit standard positions.</Copy>
            <View style={{flexDirection:'row',gap:12}}>{(['SMALL','BIG'] as const).map(choice => <Action key={choice}
              label={choice === 'SMALL' ? 'Small car' : 'Big car'} tone={size === choice ? 'primary' : undefined} onPress={()=>setSize(choice)}/>)}</View>
          </>}
          {flats.isPending && <Copy>Loading registered flats…</Copy>}
          {flats.isError && <Action label="Retry registered flats" onPress={()=>void flats.refetch()}/>}
          {flats.data?.data.length === 0 && <Copy>Create a flat before registering a vehicle.</Copy>}
          {!!flats.data?.data.length && <TextInput accessibilityLabel="Filter flats" placeholder="Filter flats" placeholderTextColor={enabled ? c.muted : colors.secondary} value={flatSearch} onChangeText={setFlatSearch} style={fieldStyle}/>}
          {flats.data?.data.filter(entry=>entry._id===flat || entry.flatNumber?.toLowerCase().includes(flatSearch.trim().toLowerCase()))
            .map(entry=><Action key={entry._id} label={'Flat '+entry.flatNumber} disabled={flat===entry._id} onPress={()=>setFlat(entry._id)}/>)}
        </>}
        <Action label="Save record" disabled={busy || !number.trim() || (section === 'Flats' && !!details.floor.trim() && !Number.isSafeInteger(Number(details.floor))) || (section === 'Vehicles' && (!flat || officeBays.isPending || (needsSize && !size)))}
          onPress={()=>void saveRecord()}/><Action label="Cancel" disabled={busy} onPress={()=>setAdding(false)}/>
      </> : !(section === 'Inventory' && (siddha || listed.data?.domain === 'SIDDHA_A')) && <Action label={section === 'Flats' ? 'Add flat' : section === 'Inventory' ? 'Add bay' : 'Register vehicle'} onPress={()=>openEditor()}/>)}
      {section === 'Cycles' && <Action label="Plan or review a cycle" onPress={()=>router.push('/allocations')}/>}
      {!adding && (section === 'Flats' || section === 'Vehicles' || managedInventory) && <Action label="Open allocation review" tone="quiet" onPress={()=>router.push('/allocations')}/>}
      {listed.isPending && <Copy>Loading…</Copy>}
      {listed.isError && <Action label="Retry directory" onPress={()=>void listed.refetch()}/>}
      {managedInventory && [...groups.entries()].map(([name, addresses])=><View key={name} style={{paddingVertical:10,gap:4,borderBottomWidth:1,borderColor:enabled ? c.rule : colors.line}}>
        <Display size={25}>{name}</Display>
        <Label>{addresses[0].side === 'OUTSIDE' ? 'OUTDOOR' : 'PHYSICAL INTERNAL SLOT'}</Label>
        {addresses.map(address=><Copy key={address._id}>{address.slotNumber} · {positionDetail(address.position)}</Copy>)}
      </View>)}
      {!managedInventory && !adding && matching?.map(e=><View key={e._id} style={{paddingVertical:10,gap:4,borderBottomWidth:1,borderColor:enabled ? c.rule : colors.line}}>
        {enabled ? <Display size={25}>{e.flatNumber ?? e.vehicleNumber ?? e.slotNumber ?? e.cycleName}</Display> : <Text style={{fontSize:22,color:colors.text}}>{e.flatNumber ?? e.vehicleNumber ?? e.slotNumber ?? e.cycleName}</Text>}
        {enabled && section === 'Cycles' && <Label>{e.status}{e.latestPublicationId ? ' · PUBLISHED' : ''}</Label>}
        <Copy>{e.account ? (e.account.exists ? (e.account.isActive?'Resident active':'Account disabled'):'No resident account')+' · '+e.vehicleCount+' vehicles' : e.flatId ? 'Flat '+e.flatId.flatNumber+' · '+(e.isActive === false ? 'Inactive' : 'Active') : e.position ? positionDetail(e.position) : e.maxCapacity ? (e.side === 'OUTSIDE' ? 'Outdoor' : 'Covered '+e.side) + ' · Capacity '+e.maxCapacity : e.startDate && e.endDate ? e.startDate.slice(0,10)+' – '+e.endDate.slice(0,10) : e.status}</Copy>
        {section === 'Flats' && <>
          <Copy>{[e.ownerName, e.wing && 'Wing '+e.wing, e.floor !== undefined && 'Floor '+e.floor, e.email, e.contactNumber].filter(Boolean).join(' · ')}</Copy>
          <Action label={'Edit flat · '+e.flatNumber} tone="quiet" onPress={()=>openEditor(e)}/>
          <Action label={'Manage resident · '+e.flatNumber} tone="quiet" onPress={()=>{setResident(e);setMessage('');}}/>
        </>}
        {section === 'Vehicles' && <Action label={'Edit vehicle · '+e.vehicleNumber} tone="quiet" onPress={()=>openEditor(e)}/>}
        {section === 'Vehicles' && <Action label={(e.isActive === false ? 'Activate ' : 'Deactivate ') + e.vehicleNumber}
          tone="quiet" disabled={busy} onPress={()=>toggleVehicle(e)}/>}
        {siddha && section === 'Vehicles' && e.vehicleType === 'CAR' && <Label>{e.size ? e.size + ' CAR' : 'SIZE UNCLASSIFIED'}</Label>}
      </View>)}
      {listed.data?.data.length === 0 && <Copy>No records.</Copy>}
      {!!listed.data?.data.length && !matching?.length && <Copy>No matching records.</Copy>}
    </>}
    {!!message && <Copy error={failed}>{message}</Copy>}
  </Frame>;
}
