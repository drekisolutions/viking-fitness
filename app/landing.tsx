import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  type ScrollViewInstance,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Circle, Line, Path, Polygon } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  ArrowRight,
  Check,
  Download,
  Globe,
  Shield,
  Smartphone,
} from 'lucide-react-native';
import { supabase } from '@/lib/supabase';
import { useUserStore } from '@/store/user';
import { useOnboardingStore } from '@/store/onboarding';
import { identifyUser, trackEvent } from '@/lib/analytics';
import {
  calculateTDEE,
  getCalorieTarget,
  adjustCaloriesForPlan,
  getMacros,
} from '@/constants/calculations';

const ANDROID_APK_URL =
  'https://expo.dev/artifacts/eas/8vZ_gnGelnvR-c4ZCAAHuMSOxASbILbe_A7u9q38TVc.apk';

// Live www.dreki-solutions.ai ("dreki-forge") palette
const FORGE = {
  obsidian: '#090909',
  obsidianDeep: '#0c0c0b',
  iron: '#141311',
  raised: '#171613',
  gold: '#e6b85b',
  goldPale: '#ffe2a1',
  goldDim: 'rgba(230, 184, 91, 0.12)',
  goldLine: 'rgba(224, 172, 71, 0.28)',
  ember: '#e99b5d',
  copper: '#b6532b',
  copperDim: 'rgba(182, 83, 43, 0.18)',
  steel: '#a7e0f3',
  ivory: '#f1ece2',
  ivorySoft: '#d8d1c2',
  muted: '#9b9487',
  danger: '#E57373',
};

const EMBERS = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  leftPct: 6 + ((i * 8.3) % 88),
  size: 3 + (i % 3) * 1.5,
  color: i % 3 === 0 ? FORGE.gold : i % 3 === 1 ? FORGE.ember : FORGE.copper,
  duration: 3400 + (i % 4) * 900,
  delay: (i % 5) * 550,
}));

function ForgeEmber({
  leftPct,
  size,
  color,
  duration,
  delay,
}: (typeof EMBERS)[number]) {
  const y = useSharedValue(0);
  const op = useSharedValue(0);

  useEffect(() => {
    op.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(0.75, { duration: duration * 0.3 }),
          withTiming(0, { duration: duration * 0.7 })
        ),
        -1,
        false
      )
    );
    y.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(-190, { duration, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 0 })
        ),
        -1,
        false
      )
    );
  }, [delay, duration, op, y]);

  const anim = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: y.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: `${leftPct}%`,
          bottom: 18,
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
        },
        anim,
      ]}
    />
  );
}

function RunicCompassBackdrop() {
  return (
    <View style={styles.compassWrap} pointerEvents="none">
      <Svg width={440} height={440} viewBox="0 0 200 200">
        <Circle cx="100" cy="100" r="88" stroke={FORGE.gold} strokeWidth="0.6" strokeOpacity="0.14" fill="none" />
        <Circle cx="100" cy="100" r="64" stroke={FORGE.gold} strokeWidth="0.5" strokeOpacity="0.1" fill="none" />
        <Polygon
          points="100,14 174,57 174,143 100,186 26,143 26,57"
          stroke={FORGE.gold}
          strokeWidth="0.6"
          strokeOpacity="0.12"
          fill="none"
        />
        <Line x1="100" y1="8" x2="100" y2="192" stroke={FORGE.gold} strokeWidth="0.6" strokeOpacity="0.12" />
        <Line x1="8" y1="100" x2="192" y2="100" stroke={FORGE.gold} strokeWidth="0.6" strokeOpacity="0.12" />
        <Path
          d="M 35 35 L 165 165 M 165 35 L 35 165"
          stroke={FORGE.gold}
          strokeWidth="0.5"
          strokeOpacity="0.1"
        />
      </Svg>
    </View>
  );
}

type SimGoal = 'glp1' | 'cut' | 'build';

const PIVOT_MODES: {
  key: string;
  label: string;
  duration: string;
  note: string;
  exercises: string[];
}[] = [
  {
    key: 'standard',
    label: 'FULL GYM',
    duration: '55 MIN',
    note: 'Heavy compound stimulus + progressive overload.',
    exercises: ['Barbell Bench Press · 4 × 6–8', 'Incline DB Press · 3 × 10', 'Weighted Dips · 3 × 8–12', 'Cable Lateral Raise · 4 × 15'],
  },
  {
    key: 'rush',
    label: '25-MIN RUSH',
    duration: '25 MIN',
    note: 'Antagonist supersets to hold 100% intensity in half the time.',
    exercises: ['Incline DB Press ↔ Chest-Supported Row · 4 × 8', 'Weighted Pushups ↔ Face Pulls · 3 × 15', 'Overhead Tricep Ext · 2 × 12'],
  },
  {
    key: 'hotel',
    label: 'HOTEL DBs',
    duration: '35 MIN',
    note: 'Zero barbells or cables required—built for road travel.',
    exercises: ['Floor DB Press (3s eccentric) · 4 × 10', '1-Arm DB Row · 4 × 10/side', 'DB Arnold Press · 3 × 12', 'DB Hammer Curl · 3 × 15'],
  },
  {
    key: 'back',
    label: 'BACK-SAFE',
    duration: '40 MIN',
    note: 'Zero axial spinal loading—joint-friendly hypertrophy.',
    exercises: ['Chest-Supported Machine Press · 4 × 10', 'Seal Row · 4 × 10', 'Belt Squat / Leg Ext · 3 × 12', 'Cable Flye · 3 × 15'],
  },
];

const RANKS = [
  { rune: 'ᛏ', name: 'THRALL', ratio: '0.75× BW', desc: 'Step onto the iron. Log your first 3 sessions.' },
  { rune: 'ᚱ', name: 'RAIDER', ratio: '1.00× BW', desc: 'Hit body-weight compound lifts and 7-day protein shield.' },
  { rune: 'ᛒ', name: 'BERSERKER', ratio: '1.25× BW', desc: '30 days forged. Adaptive TDEE locked in.' },
  { rune: 'ᛃ', name: 'JARL', ratio: '1.50× BW', desc: 'Lead a Warband raid and sustain muscle under cut.' },
  { rune: 'ᚹ', name: 'WARCHIEF', ratio: '1.75× BW', desc: 'Elite strength-to-weight ratio.' },
  { rune: 'ᛟ', name: 'ODINBORN', ratio: '2.00× BW', desc: 'Apex strength & metabolic mastery.' },
];

const TIERS = [
  {
    name: 'FREE',
    subtitle: 'Core Training & Tracking',
    monthly: '$0',
    annual: '$0',
    cta: 'START FREE',
    route: '/onboarding',
    highlight: false,
    features: [
      'Live workout timer, rest clock & PR detection',
      'Food diary, Quick Shield & barcode scanner',
      'GLP-1 shot log & Bateman wave tracker',
      'Muscle Armor Index & 21-day Adaptive TDEE',
      'Warband co-op raids & Shield Wall Passes',
    ],
  },
  {
    name: 'PREMIUM',
    subtitle: 'Full AI Arsenal',
    monthly: '$14.99/mo',
    annual: '$89/yr',
    badge: 'SAVE 50%',
    cta: 'START 7-DAY TRIAL',
    route: '/onboarding',
    highlight: false,
    features: [
      'Everything in Free',
      'AI-generated meal & workout plans (GLP-1 tuned)',
      'AI Battlefield Pivots & Salvage My Day',
      'AI voice & natural-language food parser',
      'GLP-1 Reverse-Diet & Taper Off-Ramp',
    ],
  },
  {
    name: 'PRO',
    subtitle: 'First 10 Sign-Ups: Year 1 Free',
    monthly: '$24.99/mo',
    annual: '$149/yr',
    badge: 'FOUNDING 10: $0 YR 1',
    cta: 'CLAIM FREE PRO YEAR',
    route: '#signup',
    highlight: true,
    features: [
      'Everything in Viking Premium',
      '24/7 Mimir AI Coach (context-aware chat)',
      'Plate Photo Macro Scan (Claude Vision)',
      'GLP-1 meal tolerance score (1–10)',
      'Priority AI coaching & deep progress guidance',
    ],
  },
];

export default function LandingScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 860;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { profile, setProfile } = useUserStore();
  const onboarding = useOnboardingStore();
  const isSignedIn = Boolean(profile?.onboardingComplete);

  // Live Forge Simulator state
  const [simGoal, setSimGoal] = useState<SimGoal>('glp1');
  const [simWeight, setSimWeight] = useState<number>(210);
  const [pivotIdx, setPivotIdx] = useState<number>(0);
  const [rankIdx, setRankIdx] = useState<number>(2);
  const [billing, setBilling] = useState<'annual' | 'monthly'>('annual');
  const [spotsRemaining, setSpotsRemaining] = useState<number>(10);

  // Scroll targets
  const [signupY, setSignupY] = useState(0);
  const [downloadY, setDownloadY] = useState(0);
  const [feedbackY, setFeedbackY] = useState(0);
  const [iosModalOpen, setIosModalOpen] = useState(false);

  // Sign-up form
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [goal, setGoal] = useState<'cut' | 'build' | 'recomp' | 'maintain'>('cut');
  const [onGlp1, setOnGlp1] = useState(true);
  const [signingUp, setSigningUp] = useState(false);
  const [signupMsg, setSignupMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Feedback form
  const [fbCategory, setFbCategory] = useState<'bug' | 'improvement' | 'feature'>('bug');
  const [fbEmail, setFbEmail] = useState('');
  const [fbTitle, setFbTitle] = useState('');
  const [fbDetails, setFbDetails] = useState('');
  const [sendingFb, setSendingFb] = useState(false);
  const [fbMsg, setFbMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve(supabase.rpc('get_founding_spots_remaining'))
      .then(({ data, error }) => {
        if (active && !error && typeof data === 'number') {
          setSpotsRemaining(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const simNumbers = useMemo(() => {
    const tdee = calculateTDEE(simWeight, 70, 34, 'male', 1.55);
    const goalKey = simGoal === 'glp1' ? 'cut' : simGoal;
    const base = getCalorieTarget(tdee, goalKey);
    const cals = adjustCaloriesForPlan(base, simGoal === 'glp1' ? 'glp1' : 'balanced');
    const macros = getMacros(cals, simGoal === 'glp1' ? 'glp1' : 'balanced');
    const wave =
      simGoal === 'glp1'
        ? [0.62, 0.58, 0.72, 0.85, 0.92, 1.0, 1.05]
        : simGoal === 'cut'
        ? [0.9, 0.9, 1.05, 0.9, 0.9, 1.05, 0.95]
        : [1.0, 1.08, 1.0, 1.1, 1.0, 1.08, 0.95];
    return { cals, ...macros, wave };
  }, [simGoal, simWeight]);

  const scrollTo = (y: number) => {
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
  };

  const handleFoundingSignUp = async () => {
    setSignupMsg(null);
    const trimmedEmail = email.trim();
    const trimmedName = name.trim() || 'Warrior';
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setSignupMsg({ type: 'err', text: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      setSignupMsg({ type: 'err', text: 'Password must be at least 8 characters.' });
      return;
    }

    setSigningUp(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: { data: { name: trimmedName } },
      });
      if (error) {
        setSignupMsg({ type: 'err', text: error.message });
        return;
      }
      if (!data.user) {
        setSignupMsg({ type: 'err', text: 'Could not create account. Please try again.' });
        return;
      }
      if (!data.session) {
        setSignupMsg({
          type: 'ok',
          text: 'Account created. Confirm your email, then sign in to activate your Founding Year.',
        });
        return;
      }

      await supabase.from('profiles').upsert({
        id: data.user.id,
        name: trimmedName,
        goal,
        meal_plan: onGlp1 ? 'glp1' : 'balanced',
        onboarding_complete: false,
      });

      let grantedPlan: 'free' | 'pro' = 'free';
      try {
        const res = await fetch(
          `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/claim-founding-offer`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${data.session.access_token}`,
              apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
            },
          }
        );
        const claimData = await res.json();
        if (res.ok && claimData?.claimed) {
          grantedPlan = 'pro';
          if (typeof claimData.remaining === 'number') {
            setSpotsRemaining(claimData.remaining);
          }
        }
      } catch {
        // Non-fatal
      }

      onboarding.setField('name', trimmedName);
      onboarding.setField('goal', goal);
      if (onGlp1) onboarding.setField('mealPlan', 'glp1');

      setProfile({
        id: data.user.id,
        name: trimmedName,
        email: trimmedEmail,
        age: onboarding.age || 30,
        sex: onboarding.sex || 'male',
        heightFt: onboarding.heightFt || 5,
        heightIn: onboarding.heightIn || 10,
        weightLbs: onboarding.weightLbs || 185,
        goal,
        mealPlan: onGlp1 ? 'glp1' : 'balanced',
        calories: onboarding.calories || 2200,
        protein: onboarding.protein || 180,
        carbs: onboarding.carbs || 200,
        fat: onboarding.fat || 70,
        bmi: onboarding.bmi || 26,
        plan: grantedPlan,
        onboardingComplete: false,
      });

      identifyUser(data.user.id, { plan: grantedPlan, goal, foundingOffer: grantedPlan === 'pro' });
      trackEvent('landing_signup', { plan: grantedPlan, goal });
      router.replace('/onboarding/body');
    } catch (e: any) {
      setSignupMsg({ type: 'err', text: e?.message ?? 'Sign up failed.' });
    } finally {
      setSigningUp(false);
    }
  };

  const handleFeedbackSubmit = async () => {
    setFbMsg(null);
    if (!fbTitle.trim() || !fbDetails.trim()) {
      setFbMsg({ type: 'err', text: 'Please include a short title and details.' });
      return;
    }
    setSendingFb(true);
    try {
      const { error } = await supabase.from('app_feedback').insert({
        category: fbCategory,
        email: fbEmail.trim() || null,
        title: fbTitle.trim(),
        details: fbDetails.trim(),
        platform: 'web',
      });
      if (error) {
        setFbMsg({ type: 'err', text: error.message });
        return;
      }
      trackEvent('feedback_submitted', { category: fbCategory });
      setFbTitle('');
      setFbDetails('');
      setFbMsg({
        type: 'ok',
        text: 'Logged to the forge queue. Thank you for sharpening Viking Fitness.',
      });
    } catch (e: any) {
      setFbMsg({ type: 'err', text: e?.message ?? 'Could not submit feedback.' });
    } finally {
      setSendingFb(false);
    }
  };

  const activePivot = PIVOT_MODES[pivotIdx];
  const activeRank = RANKS[rankIdx];

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <ScrollView ref={scrollRef} style={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Founding 10 Banner */}
        <TouchableOpacity
          style={styles.offerBar}
          onPress={() => scrollTo(signupY)}
          activeOpacity={0.9}
        >
          <Text style={styles.offerBarText}>
            ᚠ FOUNDING 10 WARRIORS: FIRST 10 SIGN-UPS GET 1 YEAR OF VIKING PRO FREE ({spotsRemaining}
            /10 SPOTS LEFT) →
          </Text>
        </TouchableOpacity>

        {/* Top Bar */}
        <View style={styles.navOuter}>
          <View style={styles.navInner}>
            <View style={styles.brandLockup}>
              <Image
                source={require('../assets/brand/dreki-network-mark.webp')}
                style={styles.navLogo}
                resizeMode="contain"
              />
              <View>
                <Text style={styles.brandWordmark}>VIKING FITNESS</Text>
                <Text style={styles.brandSub}>DREKI SOLUTIONS FORGE</Text>
              </View>
            </View>

            <View style={styles.navActions}>
              {isWide && (
                <>
                  <TouchableOpacity onPress={() => scrollTo(downloadY)} style={styles.navGhostBtn}>
                    <Text style={styles.navGhostText}>DOWNLOAD</Text>
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => scrollTo(feedbackY)} style={styles.navGhostBtn}>
                    <Text style={styles.navGhostText}>FEEDBACK</Text>
                  </TouchableOpacity>
                </>
              )}
              <TouchableOpacity
                onPress={() => router.push((isSignedIn ? '/(tabs)' : '/signin') as Href)}
                style={styles.navGhostBtn}
              >
                <Text style={styles.navGhostText}>
                  {isSignedIn ? 'DASHBOARD' : 'SIGN IN'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => (isSignedIn ? router.push('/(tabs)') : scrollTo(signupY))}
                style={styles.navPrimaryBtn}
                activeOpacity={0.85}
              >
                <Text style={styles.navPrimaryText}>
                  {isSignedIn ? 'OPEN APP' : 'CLAIM PRO YEAR'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Asymmetrical Hero + Live Forge Calculator */}
        <View style={styles.heroOuter}>
          <RunicCompassBackdrop />
          {EMBERS.map((e) => (
            <ForgeEmber key={e.id} {...e} />
          ))}

          <View style={[styles.heroInner, isWide && styles.heroInnerWide]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.runeTag}>ᛟ ELDER IRON · ADAPTIVE METABOLISM · GLP-1 ARMOR</Text>
              <Text style={[styles.heroTitle, !isWide && styles.heroTitleMobile]}>
                FORGE THE BODY.{'\n'}KEEP EVERY OUNCE OF IRON.
              </Text>
              <Text style={styles.heroBody}>
                Built for lifters, cuts, and GLP-1 warriors who refuse to lose strength while
                dropping fat. Real pharmacokinetics, 21-day metabolic calibration, and 24/7 Mimir AI
                coaching.
              </Text>

              <View style={[styles.heroCtas, !isWide && styles.heroCtasMobile]}>
                <TouchableOpacity
                  style={styles.ctaPrimary}
                  onPress={() => scrollTo(signupY)}
                  activeOpacity={0.88}
                >
                  <Text style={styles.ctaPrimaryText}>
                    {spotsRemaining > 0
                      ? `CLAIM FREE PRO YEAR (${spotsRemaining}/10)`
                      : 'START 7-DAY FREE TRIAL'}
                  </Text>
                  <ArrowRight size={16} color={FORGE.obsidian} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.ctaSecondary}
                  onPress={() => scrollTo(downloadY)}
                  activeOpacity={0.85}
                >
                  <Download size={15} color={FORGE.gold} />
                  <Text style={styles.ctaSecondaryText}>ANDROID APK / WEB</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Interactive Live Forge Calculator */}
            <View style={[styles.simSlab, isWide && { width: 430 }]}>
              <View style={styles.simHeader}>
                <Text style={styles.simKicker}>LIVE FORGE PREVIEW</Text>
                <Text style={styles.simSub}>TAP TO TEST YOUR TARGETS</Text>
              </View>

              <View style={styles.simRow}>
                {(
                  [
                    { k: 'glp1', l: 'GLP-1 Armor' },
                    { k: 'cut', l: 'Cut Fat' },
                    { k: 'build', l: 'Build Iron' },
                  ] as const
                ).map((g) => {
                  const active = simGoal === g.k;
                  return (
                    <TouchableOpacity
                      key={g.k}
                      style={[styles.simBtn, active && styles.simBtnOn]}
                      onPress={() => setSimGoal(g.k)}
                    >
                      <Text style={[styles.simBtnText, active && { color: FORGE.obsidian }]}>
                        {g.l}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.simRow}>
                {[160, 190, 210, 240].map((w) => {
                  const active = simWeight === w;
                  return (
                    <TouchableOpacity
                      key={w}
                      style={[styles.simBtn, active && styles.simBtnOn]}
                      onPress={() => setSimWeight(w)}
                    >
                      <Text style={[styles.simBtnText, active && { color: FORGE.obsidian }]}>
                        {w} lb
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.simStats}>
                <View style={styles.simStat}>
                  <Text style={styles.simStatLabel}>DAILY TARGET</Text>
                  <Text style={styles.simStatVal}>{simNumbers.cals}</Text>
                  <Text style={styles.simStatUnit}>kcal</Text>
                </View>
                <View style={styles.simDivider} />
                <View style={styles.simStat}>
                  <Text style={styles.simStatLabel}>PROTEIN SHIELD</Text>
                  <Text style={[styles.simStatVal, { color: FORGE.gold }]}>
                    {simNumbers.protein}g
                  </Text>
                  <Text style={styles.simStatUnit}>floor</Text>
                </View>
                <View style={styles.simDivider} />
                <View style={styles.simStat}>
                  <Text style={styles.simStatLabel}>CARB / FAT</Text>
                  <Text style={styles.simStatVal}>
                    {simNumbers.carbs}/{simNumbers.fat}
                  </Text>
                  <Text style={styles.simStatUnit}>grams</Text>
                </View>
              </View>

              <Text style={styles.waveLabel}>
                {simGoal === 'glp1'
                  ? '7-DAY SHOT WAVE (PEAK → CRUISE → REBOUND)'
                  : '7-DAY IRON <-> RATIONS CYCLING'}
              </Text>
              <View style={styles.waveBars}>
                {simNumbers.wave.map((mult, idx) => (
                  <View key={idx} style={styles.waveCol}>
                    <View
                      style={[
                        styles.waveFill,
                        {
                          height: Math.round(mult * 46),
                          backgroundColor:
                            idx < 2 && simGoal === 'glp1' ? FORGE.copper : FORGE.gold,
                        },
                      ]}
                    />
                    <Text style={styles.waveDay}>D{idx + 1}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

        {/* Interactive Battlefield Pivot Demo */}
        <View style={[styles.band, styles.bandAlt]}>
          <View style={styles.container}>
            <View style={[styles.splitRow, isWide && styles.splitRowWide]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionRune}>ᚦ BATTLEFIELD PIVOT ENGINE</Text>
                <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
                  ADAPT TODAY’S SESSION IN ONE TAP
                </Text>
                <Text style={styles.sectionLead}>
                  Tap a real-world constraint below to watch today’s training block re-forge
                  instantly—without losing progressive overload.
                </Text>

                <View style={styles.pivotTabs}>
                  {PIVOT_MODES.map((m, i) => {
                    const active = pivotIdx === i;
                    return (
                      <TouchableOpacity
                        key={m.key}
                        style={[styles.pivotTab, active && styles.pivotTabOn]}
                        onPress={() => setPivotIdx(i)}
                      >
                        <Text style={[styles.pivotTabText, active && { color: FORGE.obsidian }]}>
                          {m.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={[styles.forgedPanel, isWide && { width: 480 }]}>
                <View style={styles.panelTopBar}>
                  <Text style={styles.panelTitle}>{activePivot.label}</Text>
                  <Text style={styles.panelMeta}>{activePivot.duration}</Text>
                </View>
                <Text style={styles.panelNote}>{activePivot.note}</Text>
                <View style={styles.exerciseList}>
                  {activePivot.exercises.map((ex, i) => (
                    <View key={ex} style={styles.exerciseRow}>
                      <Text style={styles.exerciseIdx}>0{i + 1}</Text>
                      <Text style={styles.exerciseName}>{ex}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Interactive Norse Rank Ladder */}
        <View style={styles.band}>
          <View style={styles.container}>
            <Text style={styles.sectionRune}>ᛟ THE ASCENT</Text>
            <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
              SIX RANKS FROM THRALL TO ODINBORN
            </Text>

            <View style={styles.rankStrip}>
              {RANKS.map((r, i) => {
                const active = rankIdx === i;
                return (
                  <TouchableOpacity
                    key={r.name}
                    style={[styles.rankNode, active && styles.rankNodeOn]}
                    onPress={() => setRankIdx(i)}
                  >
                    <Text style={[styles.rankRune, active && { color: FORGE.obsidian }]}>
                      {r.rune}
                    </Text>
                    <Text style={[styles.rankName, active && { color: FORGE.obsidian }]}>
                      {r.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.rankDetail}>
              <Text style={styles.rankDetailTitle}>
                {activeRank.rune} {activeRank.name} — {activeRank.ratio}
              </Text>
              <Text style={styles.rankDetailDesc}>{activeRank.desc}</Text>
            </View>
          </View>
        </View>

        {/* Founding 10 Sign-Up Section */}
        <View
          style={[styles.band, styles.bandAlt]}
          onLayout={(e) => setSignupY(e.nativeEvent.layout.y)}
        >
          <View style={styles.container}>
            <View style={[styles.splitRow, isWide && styles.splitRowWide]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionRune}>ᚠ FOUNDING WARRIOR OFFER</Text>
                <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
                  FIRST 10 SIGN-UPS GET 1 YEAR OF VIKING PRO FREE
                </Text>
                <Text style={styles.sectionLead}>
                  Normally $149/year. Claim one of the {spotsRemaining} remaining Founding Warrior
                  spots—unlocking Mimir 24/7 AI Coach, Plate Photo Scan, and every Premium tool.
                </Text>

                <View style={styles.offerBullets}>
                  {[
                    '24/7 Mimir AI Coach & Plate Photo Macro Scan (Pro)',
                    'AI meal & workout plans tuned to your macros & GLP-1 wave',
                    '1-tap Battlefield Pivots & AI Salvage My Day',
                    'GLP-1 Reverse-Diet Taper, Adaptive TDEE & Warband Raids',
                  ].map((b) => (
                    <View key={b} style={styles.bulletRow}>
                      <Check size={16} color={FORGE.gold} />
                      <Text style={styles.bulletText}>{b}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={[styles.forgedPanel, isWide && { width: 460 }]}>
                <View style={styles.panelTopBar}>
                  <Text style={styles.panelTitle}>FORGE YOUR ACCOUNT</Text>
                  <Text style={styles.panelMeta}>{spotsRemaining}/10 LEFT</Text>
                </View>

                <Text style={styles.inputLabel}>NAME</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Ragnar"
                  placeholderTextColor={FORGE.muted}
                  value={name}
                  onChangeText={setName}
                />

                <Text style={styles.inputLabel}>EMAIL</Text>
                <TextInput
                  style={styles.input}
                  placeholder="warrior@example.com"
                  placeholderTextColor={FORGE.muted}
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.inputLabel}>PASSWORD</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Minimum 8 characters"
                  placeholderTextColor={FORGE.muted}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />

                <Text style={styles.inputLabel}>PRIMARY GOAL</Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      { k: 'cut', l: 'Cut Fat' },
                      { k: 'build', l: 'Build Muscle' },
                      { k: 'recomp', l: 'Recomp' },
                      { k: 'maintain', l: 'Maintain' },
                    ] as const
                  ).map((g) => (
                    <TouchableOpacity
                      key={g.k}
                      style={[styles.choiceChip, goal === g.k && styles.choiceChipOn]}
                      onPress={() => setGoal(g.k)}
                    >
                      <Text
                        style={[styles.choiceChipText, goal === g.k && { color: FORGE.obsidian }]}
                      >
                        {g.l}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={[styles.glp1Toggle, onGlp1 && styles.glp1ToggleOn]}
                  onPress={() => setOnGlp1((v) => !v)}
                >
                  <Shield size={15} color={onGlp1 ? FORGE.obsidian : FORGE.gold} />
                  <Text style={[styles.glp1ToggleText, onGlp1 && { color: FORGE.obsidian }]}>
                    {onGlp1 ? '✓ GLP-1 Muscle Armor Enabled' : 'I’m on a GLP-1 (Ozempic / Zepbound)'}
                  </Text>
                </TouchableOpacity>

                {signupMsg && (
                  <Text
                    style={[
                      styles.formFeedback,
                      { color: signupMsg.type === 'ok' ? '#66BB6A' : FORGE.danger },
                    ]}
                  >
                    {signupMsg.text}
                  </Text>
                )}

                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={handleFoundingSignUp}
                  disabled={signingUp}
                  activeOpacity={0.85}
                >
                  {signingUp ? (
                    <ActivityIndicator size="small" color={FORGE.obsidian} />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {spotsRemaining > 0
                        ? 'CLAIM FREE PRO YEAR & ENTER'
                        : 'CREATE ACCOUNT & START TRIAL'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* Download Section */}
        <View style={styles.band} onLayout={(e) => setDownloadY(e.nativeEvent.layout.y)}>
          <View style={styles.container}>
            <Text style={styles.sectionRune}>ᛞ DEPLOY ANYWHERE</Text>
            <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
              DOWNLOAD VIKING FITNESS
            </Text>

            <View style={[styles.tiersRow, isWide && styles.tiersRowWide]}>
              <View style={[styles.forgedPanel, isWide && { flex: 1 }]}>
                <Globe size={20} color={FORGE.gold} />
                <Text style={styles.downloadTitle}>WEB APP (INSTANT)</Text>
                <Text style={styles.downloadDesc}>
                  Run the full app in Chrome, Safari, or desktop with zero install.
                </Text>
                <TouchableOpacity style={styles.tierCta} onPress={() => router.push('/onboarding')}>
                  <Text style={styles.tierCtaText}>LAUNCH WEB APP</Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.forgedPanel, styles.panelHighlight, isWide && { flex: 1 }]}>
                <Download size={20} color={FORGE.ember} />
                <Text style={styles.downloadTitle}>ANDROID DIRECT APK</Text>
                <Text style={styles.downloadDesc}>
                  Direct Android build from Dreki Solutions—install immediately on any Android
                  phone.
                </Text>
                <TouchableOpacity
                  style={[styles.tierCta, styles.tierCtaHighlight]}
                  onPress={() => Linking.openURL(ANDROID_APK_URL)}
                >
                  <Text style={[styles.tierCtaText, { color: FORGE.obsidian }]}>
                    DOWNLOAD ANDROID APK
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={[styles.forgedPanel, isWide && { flex: 1 }]}>
                <Smartphone size={20} color={FORGE.steel} />
                <Text style={styles.downloadTitle}>IPHONE / IPAD</Text>
                <Text style={styles.downloadDesc}>
                  Install straight to your iPhone Home Screen via Safari—or join the iOS TestFlight
                  beta.
                </Text>
                <TouchableOpacity style={styles.tierCta} onPress={() => setIosModalOpen(true)}>
                  <Text style={styles.tierCtaText}>INSTALL ON IPHONE</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* Pricing Section */}
        <View style={[styles.band, styles.bandAlt]}>
          <View style={styles.container}>
            <Text style={styles.sectionRune}>ᚱ BATTLE PASSES</Text>
            <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
              SIMPLE, TRANSPARENT PRICING
            </Text>

            <View style={styles.billingToggle}>
              {(['annual', 'monthly'] as const).map((mode) => {
                const active = billing === mode;
                return (
                  <TouchableOpacity
                    key={mode}
                    style={[styles.billingBtn, active && styles.billingBtnActive]}
                    onPress={() => setBilling(mode)}
                  >
                    <Text style={[styles.billingText, active && styles.billingTextActive]}>
                      {mode === 'annual' ? 'ANNUAL (SAVE 50%)' : 'MONTHLY'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={[styles.tiersRow, isWide && styles.tiersRowWide]}>
              {TIERS.map((tier) => (
                <View
                  key={tier.name}
                  style={[
                    styles.forgedPanel,
                    isWide && { flex: 1 },
                    tier.highlight && styles.panelHighlight,
                  ]}
                >
                  {tier.badge && (
                    <Text style={styles.tierBadgeText}>{tier.badge}</Text>
                  )}
                  <Text style={styles.tierName}>{tier.name}</Text>
                  <Text style={styles.tierSubtitle}>{tier.subtitle}</Text>
                  <Text style={styles.tierPrice}>
                    {billing === 'annual' ? tier.annual : tier.monthly}
                  </Text>

                  <View style={styles.tierFeatures}>
                    {tier.features.map((f) => (
                      <View key={f} style={styles.bulletRow}>
                        <Check size={15} color={FORGE.gold} />
                        <Text style={styles.bulletText}>{f}</Text>
                      </View>
                    ))}
                  </View>

                  <TouchableOpacity
                    style={[styles.tierCta, tier.highlight && styles.tierCtaHighlight]}
                    onPress={() =>
                      tier.route === '#signup'
                        ? scrollTo(signupY)
                        : router.push(tier.route as Href)
                    }
                    activeOpacity={0.85}
                  >
                    <Text
                      style={[
                        styles.tierCtaText,
                        tier.highlight && { color: FORGE.obsidian },
                      ]}
                    >
                      {tier.cta}
                    </Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Feedback Form */}
        <View style={styles.band} onLayout={(e) => setFeedbackY(e.nativeEvent.layout.y)}>
          <View style={styles.container}>
            <View style={[styles.splitRow, isWide && styles.splitRowWide]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionRune}>ᚲ REPORT & SUGGEST</Text>
                <Text style={[styles.sectionTitle, !isWide && styles.sectionTitleMobile]}>
                  REPORT A BUG OR SHAPE THE ROADMAP
                </Text>
                <Text style={styles.sectionLead}>
                  Early testers build the weapon. Send bug reports, improvements, or feature
                  requests straight to our engineering queue.
                </Text>
              </View>

              <View style={[styles.forgedPanel, isWide && { width: 520 }]}>
                <Text style={styles.inputLabel}>TYPE</Text>
                <View style={styles.chipRow}>
                  {(
                    [
                      { k: 'bug', l: 'Bug Report' },
                      { k: 'improvement', l: 'Improvement' },
                      { k: 'feature', l: 'Feature Idea' },
                    ] as const
                  ).map((cat) => {
                    const active = fbCategory === cat.k;
                    return (
                      <TouchableOpacity
                        key={cat.k}
                        style={[styles.choiceChip, active && styles.choiceChipOn]}
                        onPress={() => setFbCategory(cat.k)}
                      >
                        <Text
                          style={[styles.choiceChipText, active && { color: FORGE.obsidian }]}
                        >
                          {cat.l}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.inputLabel}>EMAIL (OPTIONAL)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="So we can follow up"
                  placeholderTextColor={FORGE.muted}
                  value={fbEmail}
                  onChangeText={setFbEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />

                <Text style={styles.inputLabel}>SUMMARY</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Short title"
                  placeholderTextColor={FORGE.muted}
                  value={fbTitle}
                  onChangeText={setFbTitle}
                />

                <Text style={styles.inputLabel}>DETAILS</Text>
                <TextInput
                  style={[styles.input, { height: 90, textAlignVertical: 'top', paddingTop: 10 }]}
                  placeholder="Steps to reproduce or feature details..."
                  placeholderTextColor={FORGE.muted}
                  value={fbDetails}
                  onChangeText={setFbDetails}
                  multiline
                />

                {fbMsg && (
                  <Text
                    style={[
                      styles.formFeedback,
                      { color: fbMsg.type === 'ok' ? '#66BB6A' : FORGE.danger },
                    ]}
                  >
                    {fbMsg.text}
                  </Text>
                )}

                <TouchableOpacity
                  style={styles.submitBtnGold}
                  onPress={handleFeedbackSubmit}
                  disabled={sendingFb}
                  activeOpacity={0.85}
                >
                  {sendingFb ? (
                    <ActivityIndicator size="small" color={FORGE.obsidian} />
                  ) : (
                    <Text style={styles.submitBtnText}>SEND TO THE FORGE</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footerOuter}>
          <View style={styles.footerInner}>
            <Image
              source={require('../assets/brand/dreki-logo-horizontal.webp')}
              style={styles.footerLogo}
              resizeMode="contain"
            />
            <View style={styles.footerLinks}>
              <TouchableOpacity onPress={() => scrollTo(signupY)}>
                <Text style={styles.footerLink}>Founding Offer</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollTo(downloadY)}>
                <Text style={styles.footerLink}>Download</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => scrollTo(feedbackY)}>
                <Text style={styles.footerLink}>Feedback</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/signin')}>
                <Text style={styles.footerLink}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/privacy')}>
                <Text style={styles.footerLink}>Privacy</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push('/terms')}>
                <Text style={styles.footerLink}>Terms</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.footerCopy}>
              © {new Date().getFullYear()} Dreki Solutions LLC
            </Text>
          </View>
        </View>
      </ScrollView>

      {iosModalOpen && (
        <View style={styles.iosBackdrop}>
          <View style={styles.iosModal}>
            <Text style={styles.panelTitle}>INSTALL ON IPHONE / IPAD</Text>
            <Text style={styles.iosStep}>
              1. Open <Text style={{ color: FORGE.gold }}>viking-fitness.dreki-solutions.ai</Text> in
              Safari.
            </Text>
            <Text style={styles.iosStep}>
              2. Tap the <Text style={{ color: FORGE.gold }}>Share</Text> icon at the bottom of
              Safari.
            </Text>
            <Text style={styles.iosStep}>
              3. Scroll down and tap{' '}
              <Text style={{ color: FORGE.gold }}>Add to Home Screen</Text>.
            </Text>
            <Text style={styles.iosNote}>
              TestFlight native beta is built (`b4707b72`) and awaiting App Store Connect upload.
            </Text>
            <TouchableOpacity
              style={styles.submitBtnGold}
              onPress={() => setIosModalOpen(false)}
              activeOpacity={0.85}
            >
              <Text style={styles.submitBtnText}>GOT IT</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: FORGE.obsidian },
  scroll: { flex: 1, backgroundColor: FORGE.obsidian },

  offerBar: {
    backgroundColor: FORGE.gold,
    paddingVertical: 9,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  offerBarText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: FORGE.obsidian,
    letterSpacing: 1,
    textAlign: 'center',
  },

  navOuter: {
    borderBottomWidth: 1,
    borderBottomColor: FORGE.goldLine,
    backgroundColor: FORGE.obsidian,
  },
  navInner: {
    maxWidth: 1140,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  navLogo: { width: 34, height: 34 },
  brandWordmark: {
    fontFamily: 'Cinzel_700Bold',
    fontSize: 16,
    color: FORGE.ivory,
    letterSpacing: 1.8,
  },
  brandSub: {
    fontFamily: 'Inter_500Medium',
    fontSize: 9,
    color: FORGE.gold,
    letterSpacing: 1.6,
  },
  navActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  navGhostBtn: { paddingHorizontal: 10, paddingVertical: 8 },
  navGhostText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: FORGE.ivorySoft,
    letterSpacing: 0.9,
  },
  navPrimaryBtn: {
    backgroundColor: FORGE.ember,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 4,
  },
  navPrimaryText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: FORGE.obsidian,
    letterSpacing: 1,
  },

  heroOuter: {
    position: 'relative',
    overflow: 'hidden',
    borderBottomWidth: 1,
    borderBottomColor: FORGE.goldLine,
  },
  compassWrap: {
    position: 'absolute',
    right: -60,
    top: -40,
    opacity: 0.9,
  },
  heroInner: {
    maxWidth: 1140,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingVertical: 56,
    gap: 32,
  },
  heroInnerWide: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 44,
  },
  runeTag: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: FORGE.gold,
    letterSpacing: 1.8,
    marginBottom: 14,
  },
  heroTitle: {
    fontFamily: 'Cinzel_700Bold',
    fontSize: 48,
    lineHeight: 56,
    color: FORGE.ivory,
    letterSpacing: 1,
  },
  heroTitleMobile: { fontSize: 32, lineHeight: 39 },
  heroBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 26,
    color: FORGE.ivorySoft,
    marginTop: 16,
    maxWidth: 580,
  },
  heroCtas: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 28 },
  heroCtasMobile: { flexDirection: 'column', alignItems: 'stretch' },
  ctaPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: FORGE.ember,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 4,
  },
  ctaPrimaryText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: FORGE.obsidian,
    letterSpacing: 1,
  },
  ctaSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.goldDim,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 4,
  },
  ctaSecondaryText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: FORGE.ivory,
    letterSpacing: 1,
  },

  simSlab: {
    backgroundColor: FORGE.raised,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    borderTopWidth: 3,
    borderTopColor: FORGE.gold,
    borderRadius: 6,
    padding: 20,
    gap: 12,
  },
  simHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  simKicker: { fontFamily: 'Cinzel_700Bold', fontSize: 13, color: FORGE.gold, letterSpacing: 1 },
  simSub: { fontFamily: 'Inter_500Medium', fontSize: 10, color: FORGE.muted, letterSpacing: 0.8 },
  simRow: { flexDirection: 'row', gap: 6 },
  simBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.obsidian,
    alignItems: 'center',
  },
  simBtnOn: { backgroundColor: FORGE.gold, borderColor: FORGE.gold },
  simBtnText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: FORGE.ivorySoft },
  simStats: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: FORGE.obsidian,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    borderRadius: 4,
    paddingVertical: 12,
  },
  simStat: { flex: 1, alignItems: 'center' },
  simDivider: { width: 1, height: 34, backgroundColor: FORGE.goldLine },
  simStatLabel: { fontFamily: 'Inter_500Medium', fontSize: 9, color: FORGE.muted, letterSpacing: 1 },
  simStatVal: { fontFamily: 'Cinzel_700Bold', fontSize: 20, color: FORGE.ivory, marginTop: 2 },
  simStatUnit: { fontFamily: 'Inter_400Regular', fontSize: 10, color: FORGE.muted },
  waveLabel: { fontFamily: 'Inter_500Medium', fontSize: 10, color: FORGE.muted, letterSpacing: 0.9 },
  waveBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 62,
    paddingHorizontal: 6,
  },
  waveCol: { alignItems: 'center', gap: 4, flex: 1 },
  waveFill: { width: 16, borderRadius: 2 },
  waveDay: { fontFamily: 'Inter_400Regular', fontSize: 10, color: FORGE.muted },

  band: { paddingVertical: 56 },
  bandAlt: {
    backgroundColor: FORGE.obsidianDeep,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: FORGE.goldLine,
  },
  container: {
    maxWidth: 1140,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
  },
  sectionRune: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    color: FORGE.gold,
    letterSpacing: 1.8,
  },
  sectionTitle: {
    fontFamily: 'Cinzel_400Regular',
    fontSize: 32,
    lineHeight: 40,
    color: FORGE.ivory,
    marginTop: 8,
  },
  sectionTitleMobile: { fontSize: 25, lineHeight: 32 },
  sectionLead: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 24,
    color: FORGE.ivorySoft,
    marginTop: 10,
    maxWidth: 540,
  },

  splitRow: { gap: 28 },
  splitRowWide: { flexDirection: 'row', alignItems: 'flex-start', gap: 44 },

  pivotTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 20 },
  pivotTab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.raised,
  },
  pivotTabOn: { backgroundColor: FORGE.ember, borderColor: FORGE.ember },
  pivotTabText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: FORGE.ivory, letterSpacing: 0.9 },

  forgedPanel: {
    backgroundColor: FORGE.raised,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    borderTopWidth: 3,
    borderTopColor: FORGE.gold,
    borderRadius: 6,
    padding: 22,
    gap: 10,
  },
  panelHighlight: {
    borderColor: FORGE.gold,
    borderTopColor: FORGE.ember,
    backgroundColor: '#1d1914',
  },
  panelTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  panelTitle: { fontFamily: 'Cinzel_700Bold', fontSize: 16, color: FORGE.ivory, letterSpacing: 1 },
  panelMeta: { fontFamily: 'Inter_500Medium', fontSize: 11, color: FORGE.ember, letterSpacing: 1 },
  panelNote: { fontFamily: 'Inter_400Regular', fontSize: 13, color: FORGE.muted },
  exerciseList: { gap: 8, marginTop: 6 },
  exerciseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(224, 172, 71, 0.14)',
  },
  exerciseIdx: { fontFamily: 'Cinzel_700Bold', fontSize: 12, color: FORGE.gold },
  exerciseName: { fontFamily: 'Inter_400Regular', fontSize: 14, color: FORGE.ivory },

  rankStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 22 },
  rankNode: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.raised,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rankNodeOn: { backgroundColor: FORGE.gold, borderColor: FORGE.gold },
  rankRune: { fontFamily: 'Cinzel_700Bold', fontSize: 15, color: FORGE.gold },
  rankName: { fontFamily: 'Inter_500Medium', fontSize: 12, color: FORGE.ivory, letterSpacing: 1 },
  rankDetail: {
    marginTop: 14,
    padding: 18,
    borderLeftWidth: 3,
    borderLeftColor: FORGE.ember,
    backgroundColor: FORGE.raised,
  },
  rankDetailTitle: { fontFamily: 'Cinzel_700Bold', fontSize: 16, color: FORGE.goldPale },
  rankDetailDesc: { fontFamily: 'Inter_400Regular', fontSize: 14, color: FORGE.ivorySoft, marginTop: 4 },

  offerBullets: { gap: 10, marginTop: 22 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletText: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20, color: FORGE.ivory, flex: 1 },

  inputLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10,
    color: FORGE.muted,
    letterSpacing: 1.2,
    marginTop: 6,
  },
  input: {
    height: 42,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.obsidian,
    paddingHorizontal: 12,
    color: FORGE.ivory,
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.obsidian,
  },
  choiceChipOn: { backgroundColor: FORGE.gold, borderColor: FORGE.gold },
  choiceChipText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: FORGE.ivory },

  glp1Toggle: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.goldDim,
  },
  glp1ToggleOn: { backgroundColor: FORGE.gold, borderColor: FORGE.gold },
  glp1ToggleText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: FORGE.ivory },
  formFeedback: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 6, lineHeight: 19 },
  submitBtn: {
    marginTop: 8,
    height: 46,
    borderRadius: 4,
    backgroundColor: FORGE.ember,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnGold: {
    marginTop: 8,
    height: 46,
    borderRadius: 4,
    backgroundColor: FORGE.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    color: FORGE.obsidian,
    letterSpacing: 1,
  },

  tiersRow: { marginTop: 22, gap: 16 },
  tiersRowWide: { flexDirection: 'row', alignItems: 'stretch' },
  downloadTitle: { fontFamily: 'Cinzel_700Bold', fontSize: 17, color: FORGE.ivory },
  downloadDesc: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20, color: FORGE.ivorySoft, flex: 1 },

  billingToggle: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    backgroundColor: FORGE.raised,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    borderRadius: 4,
    padding: 4,
    marginTop: 18,
    gap: 4,
  },
  billingBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 3 },
  billingBtnActive: { backgroundColor: FORGE.gold },
  billingText: { fontFamily: 'Inter_500Medium', fontSize: 11, color: FORGE.muted, letterSpacing: 0.9 },
  billingTextActive: { color: FORGE.obsidian },

  tierBadgeText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10,
    color: FORGE.ember,
    letterSpacing: 1.2,
  },
  tierName: { fontFamily: 'Cinzel_700Bold', fontSize: 22, color: FORGE.ivory, letterSpacing: 1 },
  tierSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 13, color: FORGE.muted },
  tierPrice: { fontFamily: 'Cinzel_700Bold', fontSize: 30, color: FORGE.gold, marginVertical: 8 },
  tierFeatures: { gap: 8, flex: 1, marginBottom: 14 },
  tierCta: {
    height: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: FORGE.goldLine,
    backgroundColor: FORGE.goldDim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierCtaHighlight: { backgroundColor: FORGE.ember, borderColor: FORGE.ember },
  tierCtaText: { fontFamily: 'Inter_500Medium', fontSize: 12, color: FORGE.ivory, letterSpacing: 1 },

  footerOuter: {
    borderTopWidth: 1,
    borderTopColor: FORGE.goldLine,
    paddingVertical: 36,
    backgroundColor: FORGE.obsidianDeep,
  },
  footerInner: {
    maxWidth: 1140,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 12,
  },
  footerLogo: { width: 180, height: 40 },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 20 },
  footerLink: { fontFamily: 'Inter_400Regular', fontSize: 13, color: FORGE.ivorySoft },
  footerCopy: { fontFamily: 'Inter_400Regular', fontSize: 12, color: FORGE.muted },
  iosBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    zIndex: 50,
  },
  iosModal: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: FORGE.raised,
    borderWidth: 1,
    borderColor: FORGE.gold,
    borderTopWidth: 3,
    borderTopColor: FORGE.gold,
    borderRadius: 6,
    padding: 22,
    gap: 10,
  },
  iosStep: { fontFamily: 'Inter_400Regular', fontSize: 14, color: FORGE.ivory, lineHeight: 21 },
  iosNote: { fontFamily: 'Inter_400Regular', fontSize: 12, color: FORGE.muted, marginTop: 4 },
});
