import { WebView, type DomWebViewRef } from '@expo/dom-webview';
import { useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import { useTheme } from '../theme';
import { Note, useEditorial, usePreviewMotion } from './Editorial';
import { garageLab } from './Signature';

function StudyTool({ title, label, disabled, selected, primary, onPress }: {
  title: string; label?: string; disabled: boolean; selected?: boolean; primary?: boolean; onPress: () => void;
}) {
  const c = useEditorial();
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? title}
    accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={({pressed}) => ({
      alignItems:'center', justifyContent:'center', minHeight:44, minWidth:44, paddingHorizontal:8, flexShrink:1, borderRadius:5,
      backgroundColor:primary ? c.gold : selected ? c.ink : pressed ? c.stone : c.paper,
      opacity:disabled ? .5 : pressed && (primary || selected) ? .78 : 1,
    })}>
    <Text style={{color:primary || selected ? c.paper : c.ink,fontSize:12,fontWeight:primary || selected ? '700' : '500'}}>{title}</Text>
  </Pressable>;
}

export function ParkingStudyViewport({ selected, assigned, onSelection, onClose, onError, onDragging }: {
  selected?: string; assigned?: string; onSelection: (name: string) => void; onClose: () => void; onError: () => void; onDragging: (active: boolean) => void;
}) {
  const c = useEditorial();
  const { isDark } = useTheme();
  const motion = usePreviewMotion();
  const { height } = useWindowDimensions();
  const ref = useRef<DomWebViewRef>(null);
  const [readyUri, setReadyUri] = useState('');
  const [pan, setPan] = useState(false);
  const [preset, setPreset] = useState<'axonometric' | 'overhead'>('axonometric');
  const uri = garageLab + 'parking-study.html?' + new URLSearchParams({ ...c, v: '6b3', dark: isDark ? '1' : '0', motion: motion ? '1' : '0' }).toString();
  const ready = readyUri === uri;
  useEffect(() => {
    if (ready) ref.current?.injectJavaScript(`window.parkingStudyCommand?.('assignment',${JSON.stringify(assigned ?? null)});true;`);
  }, [assigned, ready]);

  useEffect(() => {
    const handler = AppState.addEventListener('change', state => { if (state !== 'active') onClose(); });
    const blur = Platform.OS === 'android' ? AppState.addEventListener('blur', onClose) : undefined;
    return () => { handler.remove(); blur?.remove(); };
  }, [onClose]);
  useEffect(() => {
    if (ready) return;
    const timeout = setTimeout(onError, 6500);
    return () => clearTimeout(timeout);
  }, [onError, ready, uri]);

  function command(action: string, value?: string | boolean) {
    ref.current?.injectJavaScript(`window.parkingStudyCommand?.(${JSON.stringify(action)},${JSON.stringify(value ?? null)});true;`);
  }
  function switchPreset(next: typeof preset) {
    setPreset(next);
    command('camera', next);
  }

  return <>
    <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between',gap:3,padding:6}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:2}}>
        <StudyTool title="Isometric" selected={preset === 'axonometric'} disabled={!ready} onPress={() => switchPreset('axonometric')} />
        <StudyTool title="Top-down" selected={preset === 'overhead'} disabled={!ready} onPress={() => switchPreset('overhead')} />
      </View>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:2}}>
        <StudyTool title={pan ? 'Orbit' : 'Pan'} label={pan ? 'Switch to orbit' : 'Pan view'} selected={pan} disabled={!ready}
          onPress={() => { setPan(!pan); command('pan', !pan); }} />
        <StudyTool title="Reset" label="Reset view" disabled={!ready} onPress={() => command('reset')} />
        {assigned && <StudyTool title="Focus" label="Focus assigned bay" primary disabled={!ready} onPress={() => command('focus', assigned)} />}
      </View>
    </View>
    <View style={{height:Math.min(332,Math.round(height*.39)),backgroundColor:c.paper,borderTopWidth:1,borderColor:c.rule}}
      onTouchStart={() => onDragging(true)} onTouchEnd={event => { if (!event.nativeEvent.touches.length) onDragging(false); }}
      onTouchCancel={() => onDragging(false)}>
      <WebView key={uri} ref={ref} source={{uri}} originWhitelist={[garageLab]} scrollEnabled={false} useExpoModulesBridge={false}
        webviewDebuggingEnabled={__DEV__} style={{backgroundColor:c.paper}} containerStyle={{flex:1,backgroundColor:c.paper}}
        onRenderProcessGone={onError} onContentProcessDidTerminate={onError}
        onMessage={({nativeEvent}) => {
          let message: { type?: string; value?: unknown };
          try { message = JSON.parse(nativeEvent.data); } catch { return; }
          if (message.type === 'ready') {
            command('assignment', assigned);
            command('select', selected);
            command('camera', preset);
            command('pan', pan);
            setReadyUri(uri);
          }
          if (message.type === 'bay' && typeof message.value === 'string') onSelection(message.value);
          if (message.type === 'error') onError();
          if (message.type === 'suspended') onClose();
        }} />
    </View>
    <View style={{paddingHorizontal:12,paddingVertical:7}} accessibilityLiveRegion="polite">
      <Note>{ready ? pan ? 'Drag to pan. Switch to orbit to pinch or select.' : 'Drag to orbit · Pinch to zoom · Tap a bay' : 'Preparing the architectural study…'}</Note>
      {ready && <>
        <Note>Vehicle size examples · SLOT 5 and SLOT 6</Note>
        {selected && selected !== assigned && <View style={{flexDirection:'row',flexWrap:'wrap',alignItems:'center',justifyContent:'space-between'}}>
          {assigned && <Note>Your allocation · {assigned}</Note>}
          <StudyTool title="Focus inspected bay" disabled={false} onPress={() => command('focus', selected)} />
        </View>}
      </>}
    </View>
  </>;
}
