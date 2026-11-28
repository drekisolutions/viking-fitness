import { supabase } from '@/lib/supabase';
import type { UserProfile, PlanTier } from '@/store/user';
import { useOnboardingStore } from '@/store/onboarding';
import { useTrackerStore, getTodayDateKey } from '@/store/tracker';

/**
 * Fetch the signed-in user's `profiles` row and map it to the app's
 * UserProfile shape with sensible defaults. Returns null when no profile row
 * exists yet (e.g. a brand-new auth user who hasn't completed onboarding).
 *
 * Single source of truth for the DB→client profile mapping, shared by the
 * cold-start session check (app/index.tsx), the post-checkout sync
 * (app/success.tsx), and the sign-in screen (app/signin.tsx).
 */
export async function fetchAppProfile(
  userId: string,
  email: string,
): Promise<UserProfile | null> {
  const { data: dbProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (!dbProfile) return null;

  return {
    id: userId,
    name: dbProfile.name || 'Warrior',
    email: email || '',
    age: dbProfile.age || 25,
    sex: (dbProfile.sex as 'male' | 'female') || 'male',
    heightFt: dbProfile.height_ft || 5,
    heightIn: dbProfile.height_in || 10,
    weightLbs: dbProfile.weight_lbs || 180,
    goal: dbProfile.goal || 'build',
    mealPlan: dbProfile.meal_plan || 'balanced',
    calories: dbProfile.calories || 0,
    protein: dbProfile.protein || 0,
    carbs: dbProfile.carbs || 0,
    fat: dbProfile.fat || 0,
    bmi: dbProfile.bmi || 0,
    plan: (dbProfile.plan as PlanTier) || 'free',
    onboardingComplete: dbProfile.onboarding_complete ?? false,
  };
}

/**
 * When a user signs up with email confirmation enabled, signUp() returns no
 * session so the client cannot write `profiles` until after they confirm and
 * sign in. This recovers their onboarding data from the persisted local store
 * (or Supabase auth user_metadata) and creates the `profiles` row on first
 * authenticated session.
 */
export async function upsertProfileFromOnboarding(
  userId: string,
  email: string,
  userMetadata?: Record<string, any>
): Promise<UserProfile | null> {
  const ob = useOnboardingStore.getState();
  const hasLocal = ob.calories > 0 && ob.name.trim().length > 0;
  const meta = userMetadata ?? {};
  const hasMeta = typeof meta.calories === 'number' && meta.calories > 0;

  if (!hasLocal && !hasMeta) {
    return null;
  }

  const name = hasLocal ? ob.name : String(meta.name || 'Warrior');
  const age = hasLocal ? ob.age : Number(meta.age || 25);
  const sex = hasLocal ? ob.sex : ((meta.sex as 'male' | 'female') || 'male');
  const heightFt = hasLocal ? ob.heightFt : Number(meta.height_ft || 5);
  const heightIn = hasLocal ? ob.heightIn : Number(meta.height_in || 10);
  const weightLbs = hasLocal ? ob.weightLbs : Number(meta.weight_lbs || 180);
  const goal = hasLocal ? ob.goal : String(meta.goal || 'build');
  const mealPlan = hasLocal ? ob.mealPlan : String(meta.meal_plan || 'balanced');
  const activityLevel = hasLocal ? ob.activityLevel : Number(meta.activity_level || 1.375);
  const activityLabel = hasLocal ? ob.activityLabel : String(meta.activity_label || 'Lightly Active');
  const calories = hasLocal ? ob.calories : Number(meta.calories || 2000);
  const protein = hasLocal ? ob.protein : Number(meta.protein || 150);
  const carbs = hasLocal ? ob.carbs : Number(meta.carbs || 200);
  const fat = hasLocal ? ob.fat : Number(meta.fat || 65);
  const bmi = hasLocal ? ob.bmi : Number(meta.bmi || 25);

  const { error } = await supabase.from('profiles').upsert({
    id: userId,
    name,
    age,
    sex,
    height_ft: heightFt,
    height_in: heightIn,
    weight_lbs: weightLbs,
    goal,
    meal_plan: mealPlan,
    activity_level: activityLevel,
    activity_label: activityLabel,
    calories,
    protein,
    carbs,
    fat,
    bmi,
    onboarding_complete: true,
  });

  if (error) return null;

  const tracker = useTrackerStore.getState();
  if (tracker.weightLogs.length === 0 && weightLbs > 0) {
    tracker.logWeight(userId, {
      logDate: getTodayDateKey(),
      weightLbs,
      notes: 'Starting weight',
    });
  }
  if (mealPlan === 'glp1') {
    tracker.setGlp1Config(userId, {
      enabled: true,
      proteinFloorG: Math.max(100, protein || 120),
    });
  }

  return fetchAppProfile(userId, email);
}
