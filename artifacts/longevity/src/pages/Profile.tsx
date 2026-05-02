import { useGetProfile, useUpsertProfile, getGetProfileQueryKey } from "@workspace/api-client-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { useEffect, useRef } from "react";

// Treat empty strings (and explicit null/undefined) as null BEFORE coercion so
// blank optional inputs do not silently become 0.
const optionalNumber = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.coerce.number().nullable(),
).nullable().optional();

const profileSchema = z.object({
  fullName: z.string().optional().nullable(),
  sex: z.string().optional().nullable(),
  dateOfBirth: z.string().optional().nullable(),
  heightCm: optionalNumber,
  weightKg: optionalNumber,
  bodyFatPct: optionalNumber,
  restingHeartRate: optionalNumber,
  vo2Max: optionalNumber,
  systolicBp: optionalNumber,
  diastolicBp: optionalNumber,
  smoker: z.boolean().optional().nullable(),
  diabetes: z.boolean().optional().nullable(),
  atrialFibrillation: z.boolean().optional().nullable(),
  priorStroke: z.boolean().optional().nullable(),
  cancerHistory: z.string().optional().nullable(),
  familyHistory: z.string().optional().nullable(),
  medicalHistory: z.string().optional().nullable(),
  allergies: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  // Lifestyle
  alcoholUnitsPerWeek: optionalNumber,
  exerciseDaysPerWeek: optionalNumber,
  cardioMinutesPerWeek: optionalNumber,
  strengthSessionsPerWeek: optionalNumber,
  stepsPerDay: optionalNumber,
  sleepHoursPerNight: optionalNumber,
  sleepScore: optionalNumber,
  stressLevel: optionalNumber,
  caffeineCupsPerDay: optionalNumber,
  mindfulnessMinutesPerWeek: optionalNumber,
  dietPattern: z.string().optional().nullable(),
  lifestyleNotes: z.string().optional().nullable(),
  // Female-specific reproductive & hormonal screening
  endometriosisDiagnosed: z.boolean().optional().nullable(),
  acneIssues: z.boolean().optional().nullable(),
  excessiveHairGrowth: z.boolean().optional().nullable(),
  scalpHairThinning: z.boolean().optional().nullable(),
  bodyOdorIssues: z.boolean().optional().nullable(),
  excessivePeriodPain: z.boolean().optional().nullable(),
  menorrhagia: z.boolean().optional().nullable(),
  oligomenorrhea: z.boolean().optional().nullable(),
  amenorrhea: z.boolean().optional().nullable(),
});

type ProfileFormValues = z.infer<typeof profileSchema>;

const NUMERIC_NULLABLE_KEYS = [
  "heightCm",
  "weightKg",
  "bodyFatPct",
  "restingHeartRate",
  "vo2Max",
  "systolicBp",
  "diastolicBp",
  "alcoholUnitsPerWeek",
  "exerciseDaysPerWeek",
  "cardioMinutesPerWeek",
  "strengthSessionsPerWeek",
  "stepsPerDay",
  "sleepHoursPerNight",
  "sleepScore",
  "stressLevel",
  "caffeineCupsPerDay",
  "mindfulnessMinutesPerWeek",
] as const;

export default function Profile() {
  const { data: profile, isLoading } = useGetProfile();
  const upsertProfile = useUpsertProfile();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const form = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: "",
      sex: "",
      dateOfBirth: "",
      heightCm: null,
      weightKg: null,
      bodyFatPct: null,
      restingHeartRate: null,
      vo2Max: null,
      systolicBp: null,
      diastolicBp: null,
      smoker: false,
      diabetes: false,
      atrialFibrillation: false,
      priorStroke: false,
      cancerHistory: "",
      familyHistory: "",
      medicalHistory: "",
      allergies: "",
      notes: "",
      alcoholUnitsPerWeek: null,
      exerciseDaysPerWeek: null,
      cardioMinutesPerWeek: null,
      strengthSessionsPerWeek: null,
      stepsPerDay: null,
      sleepHoursPerNight: null,
      sleepScore: null,
      stressLevel: null,
      caffeineCupsPerDay: null,
      mindfulnessMinutesPerWeek: null,
      dietPattern: "",
      lifestyleNotes: "",
      endometriosisDiagnosed: null,
      acneIssues: null,
      excessiveHairGrowth: null,
      scalpHairThinning: null,
      bodyOdorIssues: null,
      excessivePeriodPain: null,
      menorrhagia: null,
      oligomenorrhea: null,
      amenorrhea: null,
    },
  });

  // Watch sex so the Reproductive & Hormonal section appears/hides reactively.
  const watchedSex = form.watch("sex");
  const showFemaleSection = watchedSex === "female";

  const isInitialized = useRef(false);
  useEffect(() => {
    if (profile && !isInitialized.current) {
      form.reset({
        ...profile,
        fullName: profile.fullName || "",
        sex: profile.sex || "",
        dateOfBirth: profile.dateOfBirth ? profile.dateOfBirth.split("T")[0] : "",
        cancerHistory: profile.cancerHistory || "",
        familyHistory: profile.familyHistory || "",
        medicalHistory: profile.medicalHistory || "",
        allergies: profile.allergies || "",
        notes: profile.notes || "",
        dietPattern: profile.dietPattern || "",
        lifestyleNotes: profile.lifestyleNotes || "",
      });
      isInitialized.current = true;
    }
  }, [profile, form]);

  const onSubmit = (data: ProfileFormValues) => {
    const cleanData: Record<string, unknown> = { ...data };
    for (const k of NUMERIC_NULLABLE_KEYS) {
      const v = cleanData[k];
      if (v === "" || v == null || (typeof v === "number" && Number.isNaN(v))) {
        cleanData[k] = null;
      }
    }
    // Empty strings break server-side coercion for typed-string fields
    // (e.g. dateOfBirth uses zod.coerce.date(), which rejects ""). Normalise
    // any blank optional string field to null before submitting.
    for (const k of ["dateOfBirth", "sex", "dietPattern"] as const) {
      if (cleanData[k] === "") cleanData[k] = null;
    }
    upsertProfile.mutate(
      { data: cleanData as ProfileFormValues },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getGetProfileQueryKey() });
          toast({
            title: "Profile updated",
            description: "Your clinical and lifestyle profile has been saved.",
          });
        },
        onError: () => {
          toast({
            title: "Error",
            description: "Failed to save profile. Please try again.",
            variant: "destructive",
          });
        },
      },
    );
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-[600px] w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-4xl">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-serif font-medium tracking-tight">Patient Profile</h1>
        <p className="text-muted-foreground">
          Demographics, vitals, history, and current lifestyle — all inputs feed the longevity model.
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Demographics</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <FormField control={form.control} name="fullName" render={({ field }) => (
                <FormItem>
                  <FormLabel>Full Name</FormLabel>
                  <FormControl><Input {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="sex" render={({ field }) => (
                <FormItem>
                  <FormLabel>Sex at Birth</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || undefined}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select sex" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="female">Female</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="dateOfBirth" render={({ field }) => (
                <FormItem>
                  <FormLabel>Date of Birth</FormLabel>
                  <FormControl><Input type="date" {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="heightCm" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Height (cm)</FormLabel>
                    <FormControl><Input type="number" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="weightKg" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Weight (kg)</FormLabel>
                    <FormControl><Input type="number" step="0.1" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Baseline Vitals</CardTitle>
              <CardDescription>
                Steady-state values. Use the Vitals page to log time-series readings (BP, sleep, RHR, HRV).
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="systolicBp" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Systolic BP (mmHg)</FormLabel>
                    <FormControl>
                      <Input type="number" step="1" placeholder="e.g. 118" data-testid="profile-sbp" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="diastolicBp" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Diastolic BP (mmHg)</FormLabel>
                    <FormControl>
                      <Input type="number" step="1" placeholder="e.g. 76" data-testid="profile-dbp" {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="restingHeartRate" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Resting HR (bpm)</FormLabel>
                    <FormControl><Input type="number" step="1" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="vo2Max" render={({ field }) => (
                  <FormItem>
                    <FormLabel>VO2 Max (mL/kg/min)</FormLabel>
                    <FormControl><Input type="number" step="0.1" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
              <FormField control={form.control} name="bodyFatPct" render={({ field }) => (
                <FormItem>
                  <FormLabel>Body Fat (%)</FormLabel>
                  <FormControl><Input type="number" step="0.1" {...field} value={field.value ?? ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Medical History Toggles</CardTitle>
              <CardDescription>Major risk factors and conditions.</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <FormField control={form.control} name="smoker" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Current/Past Smoker</FormLabel>
                  </div>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="diabetes" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Diabetes (Type 1 or 2)</FormLabel>
                  </div>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="atrialFibrillation" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Atrial Fibrillation</FormLabel>
                  </div>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="priorStroke" render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Prior Stroke / TIA</FormLabel>
                  </div>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <Card className="border-border/60 shadow-sm" data-testid="card-lifestyle">
            <CardHeader>
              <CardTitle>Current Lifestyle</CardTitle>
              <CardDescription>
                These inputs feed the holistic lifestyle score and adjust your stroke risk and recovery models.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <FormField control={form.control} name="exerciseDaysPerWeek" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Exercise days / week</FormLabel>
                    <FormControl><Input type="number" min="0" max="7" step="1" placeholder="0-7" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="cardioMinutesPerWeek" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cardio min / week</FormLabel>
                    <FormControl><Input type="number" min="0" step="5" placeholder="e.g. 150" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="strengthSessionsPerWeek" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Strength sessions / week</FormLabel>
                    <FormControl><Input type="number" min="0" step="1" placeholder="e.g. 2" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <FormField control={form.control} name="stepsPerDay" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Average steps / day</FormLabel>
                    <FormControl><Input type="number" min="0" step="500" placeholder="e.g. 8000" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="sleepHoursPerNight" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sleep hours / night</FormLabel>
                    <FormControl><Input type="number" min="0" max="14" step="0.1" placeholder="e.g. 7.5" data-testid="profile-sleep-hours" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="sleepScore" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Sleep score (0-100)</FormLabel>
                    <FormControl><Input type="number" min="0" max="100" step="1" placeholder="e.g. 82" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <FormField control={form.control} name="alcoholUnitsPerWeek" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Alcohol units / week</FormLabel>
                    <FormControl><Input type="number" min="0" step="1" placeholder="e.g. 4" data-testid="profile-alcohol" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="caffeineCupsPerDay" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Caffeine cups / day</FormLabel>
                    <FormControl><Input type="number" min="0" step="1" placeholder="e.g. 2" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="mindfulnessMinutesPerWeek" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Mindfulness min / week</FormLabel>
                    <FormControl><Input type="number" min="0" step="5" placeholder="e.g. 60" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField control={form.control} name="stressLevel" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Stress level (1-10)</FormLabel>
                    <FormControl><Input type="number" min="1" max="10" step="1" placeholder="1 low - 10 high" {...field} value={field.value ?? ""} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="dietPattern" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Diet pattern</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || undefined}>
                      <FormControl><SelectTrigger data-testid="profile-diet"><SelectValue placeholder="Select pattern" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="mediterranean">Mediterranean</SelectItem>
                        <SelectItem value="low-carb">Low-carb</SelectItem>
                        <SelectItem value="omnivore">Omnivore (mixed)</SelectItem>
                        <SelectItem value="vegetarian">Vegetarian</SelectItem>
                        <SelectItem value="vegan">Vegan</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>

              <FormField control={form.control} name="lifestyleNotes" render={({ field }) => (
                <FormItem>
                  <FormLabel>Lifestyle notes</FormLabel>
                  <FormControl>
                    <Textarea
                      className="min-h-20"
                      placeholder="E.g., Zone-2 walks 4x/week, 1 strength session, vegetarian Mon-Thu, 2 coffees, no alcohol on weekdays..."
                      {...field}
                      value={field.value || ""}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          {showFemaleSection && (
            <Card className="border-border/60 shadow-sm" data-testid="card-female-health">
              <CardHeader>
                <CardTitle>Reproductive & Hormonal Health</CardTitle>
                <CardDescription>
                  Optional screening questions. Answers are factored into the longevity dossier and
                  supplements report (e.g. PCOS pattern, iron status, bone-health risk). Skip any
                  you'd rather not answer.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div>
                  <p className="text-sm font-medium text-muted-foreground mb-3">
                    Diagnoses & dermatologic / androgenic signs
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="endometriosisDiagnosed" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Have you ever been diagnosed with endometriosis?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-endometriosis"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="acneIssues" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you have problems with acne?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-acne"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="excessiveHairGrowth" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you have problems with excessive bodily or facial hair growth?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-hirsutism"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="scalpHairThinning" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you have problems with thinning hair on your scalp?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-scalp-thinning"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="bodyOdorIssues" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you have problems with body odour?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-body-odor"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div>
                  <p className="text-sm font-medium text-muted-foreground mb-3">
                    Menstrual cycle
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField control={form.control} name="excessivePeriodPain" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you have excessive period pains?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-dysmenorrhea"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="menorrhagia" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you suffer from menorrhagia (abnormally heavy or prolonged periods)?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-menorrhagia"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="oligomenorrhea" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you suffer from oligomenorrhea (infrequent periods, cycles longer than 35 days)?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-oligomenorrhea"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="amenorrhea" render={({ field }) => (
                      <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                        <FormLabel className="text-sm font-normal pr-4">
                          Do you suffer from amenorrhea (absence of menstruation)?
                        </FormLabel>
                        <FormControl>
                          <Switch
                            checked={!!field.value}
                            onCheckedChange={field.onChange}
                            data-testid="female-amenorrhea"
                          />
                        </FormControl>
                      </FormItem>
                    )} />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="border-border/60 shadow-sm">
            <CardHeader>
              <CardTitle>Detailed History</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <FormField control={form.control} name="familyHistory" render={({ field }) => (
                <FormItem>
                  <FormLabel>Family History</FormLabel>
                  <FormControl><Textarea className="min-h-24" placeholder="E.g., Father had MI at 55..." {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="medicalHistory" render={({ field }) => (
                <FormItem>
                  <FormLabel>General Medical History</FormLabel>
                  <FormControl><Textarea className="min-h-24" placeholder="Prior surgeries, ongoing conditions..." {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="cancerHistory" render={({ field }) => (
                <FormItem>
                  <FormLabel>Cancer History</FormLabel>
                  <FormControl><Textarea className="min-h-20" {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />

              <FormField control={form.control} name="allergies" render={({ field }) => (
                <FormItem>
                  <FormLabel>Allergies</FormLabel>
                  <FormControl><Textarea className="min-h-20" {...field} value={field.value || ""} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
            </CardContent>
          </Card>

          <div className="flex justify-end pt-4 pb-12">
            <Button type="submit" size="lg" disabled={upsertProfile.isPending} data-testid="profile-save">
              {upsertProfile.isPending ? "Saving..." : "Save Profile"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
