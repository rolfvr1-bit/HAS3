import { useState } from "react";
import { useListVitals, useGetRecoveryStatus, useCreateVital, useDeleteVital, getListVitalsQueryKey, getGetRecoveryStatusQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Activity, Heart, Flame, Scale } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const addVitalSchema = z.object({
  kind: z.string().min(1, "Type is required"),
  value: z.coerce.number().min(0, "Invalid value"),
  unit: z.string().min(1, "Required"),
  measuredAt: z.string().min(1, "Required"),
  notes: z.string().optional()
});

export default function Vitals() {
  const { data: vitals, isLoading } = useListVitals();
  const { data: recovery } = useGetRecoveryStatus();
  const createVital = useCreateVital();
  const deleteVital = useDeleteVital();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const form = useForm<z.infer<typeof addVitalSchema>>({
    resolver: zodResolver(addVitalSchema),
    defaultValues: { kind: "RHR", value: 0, unit: "bpm", measuredAt: new Date().toISOString().split('T')[0], notes: "" }
  });

  const onSubmit = (data: z.infer<typeof addVitalSchema>) => {
    createVital.mutate({ 
      data: {
        ...data,
        measuredAt: new Date(data.measuredAt).toISOString()
      } 
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListVitalsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetRecoveryStatusQueryKey() });
        toast({ title: "Added successfully", description: `Vital has been recorded.` });
        setOpen(false);
        form.reset();
      },
      onError: () => toast({ title: "Error", description: "Failed to log vital.", variant: "destructive" })
    });
  };

  const handleDelete = (id: number) => {
    deleteVital.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListVitalsQueryKey() });
        toast({ title: "Deleted", description: "Record removed." });
      }
    });
  };

  if (isLoading) return <Skeleton className="h-[400px] w-full" />;

  const vitalsByKind = {
    RHR: vitals?.filter(v => v.kind === "RHR") || [],
    HRV: vitals?.filter(v => v.kind === "HRV") || [],
    VO2_MAX: vitals?.filter(v => v.kind === "VO2_MAX") || [],
    WEIGHT: vitals?.filter(v => v.kind === "WEIGHT") || [],
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">Vitals & Recovery</h1>
          <p className="text-muted-foreground">Daily physiological metrics and readiness.</p>
        </div>
        
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" /> Log Vital</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Log Daily Vital</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField control={form.control} name="kind" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Metric</FormLabel>
                    <Select onValueChange={(val) => {
                      field.onChange(val);
                      if (val === 'RHR') form.setValue('unit', 'bpm');
                      if (val === 'HRV') form.setValue('unit', 'ms');
                      if (val === 'VO2_MAX') form.setValue('unit', 'mL/kg/min');
                      if (val === 'WEIGHT') form.setValue('unit', 'kg');
                      if (val === 'BODY_FAT_PCT') form.setValue('unit', '%');
                    }} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="RHR">Resting Heart Rate</SelectItem>
                        <SelectItem value="HRV">Heart Rate Variability</SelectItem>
                        <SelectItem value="VO2_MAX">VO2 Max</SelectItem>
                        <SelectItem value="WEIGHT">Weight</SelectItem>
                        <SelectItem value="BODY_FAT_PCT">Body Fat</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )} />
                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="value" render={({ field }) => (
                    <FormItem><FormLabel>Value</FormLabel><FormControl><Input type="number" step="any" {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="unit" render={({ field }) => (
                    <FormItem><FormLabel>Unit</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="measuredAt" render={({ field }) => (
                  <FormItem><FormLabel>Date</FormLabel><FormControl><Input type="date" {...field} /></FormControl></FormItem>
                )} />
                <Button type="submit" className="w-full" disabled={createVital.isPending}>Save Record</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      {recovery && (
        <Card className="border-border/60 bg-primary/5 shadow-sm">
          <CardContent className="p-6 md:p-8 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <div className="text-sm font-medium text-primary mb-1 uppercase tracking-wider">Recovery Status</div>
              <div className="text-4xl font-serif font-medium text-foreground mb-2">{recovery.status}</div>
              <p className="text-muted-foreground">{recovery.message}</p>
            </div>
            <div className="flex gap-8">
              <div className="text-center">
                <div className="text-3xl font-light">{recovery.rhr7d || '--'}</div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider mt-1">7d RHR</div>
              </div>
              <div className="text-center">
                <div className="text-3xl font-light">{recovery.hrv7d || '--'}</div>
                <div className="text-xs text-muted-foreground uppercase tracking-wider mt-1">7d HRV</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-border/60 shadow-sm">
          <CardHeader><CardTitle className="flex items-center gap-2"><Heart className="h-5 w-5 text-danger" /> Resting Heart Rate</CardTitle></CardHeader>
          <CardContent>
            {vitalsByKind.RHR.length > 0 ? (
              <div className="space-y-2">
                {vitalsByKind.RHR.slice(0, 5).map(v => (
                  <div key={v.id} className="flex justify-between items-center py-2 border-b border-border/40 last:border-0">
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">{v.value} {v.unit}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No RHR data</p>}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader><CardTitle className="flex items-center gap-2"><Activity className="h-5 w-5 text-primary" /> Heart Rate Variability</CardTitle></CardHeader>
          <CardContent>
            {vitalsByKind.HRV.length > 0 ? (
              <div className="space-y-2">
                {vitalsByKind.HRV.slice(0, 5).map(v => (
                  <div key={v.id} className="flex justify-between items-center py-2 border-b border-border/40 last:border-0">
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">{v.value} {v.unit}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No HRV data</p>}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader><CardTitle className="flex items-center gap-2"><Flame className="h-5 w-5 text-warning" /> VO2 Max</CardTitle></CardHeader>
          <CardContent>
            {vitalsByKind.VO2_MAX.length > 0 ? (
              <div className="space-y-2">
                {vitalsByKind.VO2_MAX.slice(0, 5).map(v => (
                  <div key={v.id} className="flex justify-between items-center py-2 border-b border-border/40 last:border-0">
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">{v.value} {v.unit}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No VO2 Max data</p>}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader><CardTitle className="flex items-center gap-2"><Scale className="h-5 w-5 text-success" /> Body Weight</CardTitle></CardHeader>
          <CardContent>
            {vitalsByKind.WEIGHT.length > 0 ? (
              <div className="space-y-2">
                {vitalsByKind.WEIGHT.slice(0, 5).map(v => (
                  <div key={v.id} className="flex justify-between items-center py-2 border-b border-border/40 last:border-0">
                    <span className="text-sm">{new Date(v.measuredAt).toLocaleDateString()}</span>
                    <span className="font-medium">{v.value} {v.unit}</span>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No weight data</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
