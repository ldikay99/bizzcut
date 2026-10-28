// One icon per lane, used on lane headers, clips, the Add menu and the inspector: you can tell what a clip does
// at a glance (icon + name + lane colour).
import { AudioLines, Blend, Captions, Clapperboard, Layers, Music, Palette, Sparkle, Type, Video, Mic } from 'lucide-react';
import type { TrackId } from '../../api/types';

export function LaneIcon({ track, size = 13 }: { track: TrackId | 'video' | 'voice' | 'music' | 'sfx'; size?: number }) {
  switch (track) {
    case 'camera':
      return <Video size={size} />;
    case 'overlay':
      return <Layers size={size} />;
    case 'text':
      return <Type size={size} />;
    case 'captions':
      return <Captions size={size} />;
    case 'transitions':
      return <Blend size={size} />;
    case 'grade':
      return <Palette size={size} />;
    case 'audio':
      return <AudioLines size={size} />;
    case 'video':
      return <Clapperboard size={size} />;
    case 'voice':
      return <Mic size={size} />;
    case 'music':
      return <Music size={size} />;
    case 'sfx':
      return <Sparkle size={size} />;
    default:
      return <Layers size={size} />;
  }
}
