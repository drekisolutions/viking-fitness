import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Volume2, VolumeX } from 'lucide-react-native';
import { colors, fonts, radius } from '@/constants/theme';

const OPENING_VIDEO = require('../assets/opening.mp4');

interface OpeningVideoSplashProps {
  onFinish: () => void;
}

export function OpeningVideoSplash({ onFinish }: OpeningVideoSplashProps) {
  const [muted, setMuted] = useState(true);
  const [done, setDone] = useState(false);

  const finish = () => {
    if (done) return;
    setDone(true);
    onFinish();
  };

  const player = useVideoPlayer(OPENING_VIDEO, (p) => {
    p.loop = false;
    p.muted = true;
    p.play();
  });

  useEffect(() => {
    const sub = player.addListener('playToEnd', () => {
      finish();
    });
    // Safety fallback so a stalled decoder never blocks entry into the app
    const fallback = setTimeout(finish, 9500);
    return () => {
      sub.remove();
      clearTimeout(fallback);
    };
  }, [player]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    player.muted = next;
  };

  if (done) return null;

  return (
    <View style={styles.overlay}>
      <VideoView
        player={player}
        style={styles.video}
        contentFit="contain"
        nativeControls={false}
      />

      <View style={styles.controlsRow}>
        <TouchableOpacity style={styles.pillBtn} onPress={toggleMute} activeOpacity={0.8}>
          {muted ? (
            <VolumeX size={16} color={colors.gold} />
          ) : (
            <Volume2 size={16} color={colors.gold} />
          )}
          <Text style={styles.pillText}>{muted ? 'SOUND OFF' : 'SOUND ON'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.skipBtn} onPress={finish} activeOpacity={0.85}>
          <Text style={styles.skipText}>SKIP →</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9999,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  controlsRow: {
    position: 'absolute',
    top: 48,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(9, 9, 9, 0.72)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillText: {
    fontFamily: fonts.bodyMedium,
    fontSize: 11,
    color: colors.frost,
    letterSpacing: 0.8,
  },
  skipBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(230, 184, 91, 0.16)',
    borderWidth: 1,
    borderColor: colors.gold,
  },
  skipText: {
    fontFamily: fonts.heading,
    fontSize: 12,
    color: colors.gold,
    letterSpacing: 1.2,
  },
});
