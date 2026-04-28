import { useState } from "react";
import { useListMedications, useCreateMedication, useDeleteMedication, getListMedicationsQueryKey } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, Pill, Leaf } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const addMedSchema = z.object({
  name: z.string().min(1, "Name is required"),
  kind: z.string().min(1, "Kind is required"),
  dose: z.string().optional(),
  frequency: z.string().optional(),
  notes: z.string().optional()
});

export default function Medications() {
  const { data: medications, isLoading } = useListMedications();
  const createMed = useCreateMedication();
  const deleteMed = useDeleteMedication();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);

  const form = useForm<z.infer<typeof addMedSchema>>({
    resolver: zodResolver(addMedSchema),
    defaultValues: { name: "", kind: "SUPPLEMENT", dose: "", frequency: "", notes: "" }
  });

  const onSubmit = (data: z.infer<typeof addMedSchema>) => {
    createMed.mutate({ data }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListMedicationsQueryKey() });
        toast({ title: "Added successfully", description: `${data.name} has been added to your list.` });
        setOpen(false);
        form.reset();
      },
      onError: () => toast({ title: "Error", description: "Failed to add item.", variant: "destructive" })
    });
  };

  const handleDelete = (id: number) => {
    deleteMed.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListMedicationsQueryKey() });
        toast({ title: "Deleted", description: "Item removed from your list." });
      }
    });
  };

  if (isLoading) return <Skeleton className="h-[400px] w-full" />;

  const meds = medications?.filter(m => m.kind === "MEDICATION") || [];
  const supps = medications?.filter(m => m.kind === "SUPPLEMENT") || [];

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-serif font-medium tracking-tight">Medications & Supplements</h1>
          <p className="text-muted-foreground">Active pharmacotherapy and nutritional support.</p>
        </div>
        
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button><Plus className="h-4 w-4 mr-2" /> Add Item</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Medication or Supplement</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField control={form.control} name="name" render={({ field }) => (
                  <FormItem><FormLabel>Name</FormLabel><FormControl><Input {...field} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="kind" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Type</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="MEDICATION">Prescription Medication</SelectItem>
                        <SelectItem value="SUPPLEMENT">Supplement / OTC</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )} />
                <div className="grid grid-cols-2 gap-4">
                  <FormField control={form.control} name="dose" render={({ field }) => (
                    <FormItem><FormLabel>Dose</FormLabel><FormControl><Input placeholder="e.g. 10mg" {...field} /></FormControl></FormItem>
                  )} />
                  <FormField control={form.control} name="frequency" render={({ field }) => (
                    <FormItem><FormLabel>Frequency</FormLabel><FormControl><Input placeholder="e.g. Daily" {...field} /></FormControl></FormItem>
                  )} />
                </div>
                <Button type="submit" className="w-full" disabled={createMed.isPending}>Save</Button>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div>
          <h2 className="text-xl font-serif font-medium mb-4 flex items-center gap-2">
            <Pill className="h-5 w-5 text-primary" /> Medications
          </h2>
          <div className="space-y-3">
            {meds.length === 0 ? <p className="text-muted-foreground text-sm">No active medications.</p> : null}
            {meds.map(m => (
              <Card key={m.id} className="border-border/60 shadow-sm relative group">
                <CardContent className="p-4 flex justify-between items-start">
                  <div>
                    <h4 className="font-medium">{m.name}</h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      {m.dose} • {m.frequency}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-danger" onClick={() => handleDelete(m.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        <div>
          <h2 className="text-xl font-serif font-medium mb-4 flex items-center gap-2">
            <Leaf className="h-5 w-5 text-success" /> Supplements
          </h2>
          <div className="space-y-3">
            {supps.length === 0 ? <p className="text-muted-foreground text-sm">No active supplements.</p> : null}
            {supps.map(m => (
              <Card key={m.id} className="border-border/60 shadow-sm relative group">
                <CardContent className="p-4 flex justify-between items-start">
                  <div>
                    <h4 className="font-medium">{m.name}</h4>
                    <p className="text-sm text-muted-foreground mt-1">
                      {m.dose} • {m.frequency}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-danger" onClick={() => handleDelete(m.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
