import { useEffect, useState } from 'react';
import { View, ActivityIndicator, Platform } from 'react-native';
import { Redirect } from 'expo-router';
import LandingScreen from '@/app/landing';
import { useUserStore } from '@/store/user';
import { useOnboardingStore } from '@/store/onboarding';
import { useTrackerStore } from '@/store/tracker';
import { supabase } from '@/lib/supabase';
import { fetchAppProfile, upsertProfileFromOnboarding } from '@/lib/session';
import { colors } from '@/constants/theme';

export default function Index() {
  const { profile, _hasHydrated, setProfile } = useUserStore();
  const { initFromProfile } = useOnboardingStore();
  const [sessionChecked, setSessionChecked] = useState(false);

  useEffect(() => {
    let mounted = true;

    const checkSession = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user && mounted) {
          let profileData = await fetchAppProfile(
            session.user.id,
            session.user.email || ''
          );
          if (!profileData) {
            profileData = await upsertProfileFromOnboarding(
              session.user.id,
              session.user.email || '',
              session.user.user_metadata
            );
          }
          if (profileData && mounted) {
            setProfile(profileData);
            initFromProfile(profileData);
            await useTrackerStore.getState().hydrateFromSupabase(session.user.id);
          }
        }
      } catch (_) {
        // Treat errors as logged-out or fall back to persisted guest state
      } finally {
        if (mounted) setSessionChecked(true);
      }
    };

    checkSession();
    return () => {
      mounted = false;
    };
  }, [initFromProfile, setProfile]);

  const isStandalonePwa =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    ((window.navigator as any).standalone === true ||
      window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
      window.location.search.includes('source=pwa'));

  if (Platform.OS === 'web' && !isStandalonePwa) {
    return <LandingScreen />;
  }

  if (!_hasHydrated || !sessionChecked) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.black,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (profile?.onboardingComplete) {
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/onboarding" />;
}
