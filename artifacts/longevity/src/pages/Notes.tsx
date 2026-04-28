import { useState } from "react";
import { useListNotes, useCreateNote, useDeleteNote, getListNotesQueryKey } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Trash2, FileText, Stethoscope } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

const addNoteSchema = z.object({
  body: z.string().min(1, "Note cannot be empty"),
  tag: z.string().optional()
});

export default function Notes() {
  const { data: notes, isLoading } = useListNotes();
  const createNote = useCreateNote();
  const deleteNote = useDeleteNote();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const form = useForm<z.infer<typeof addNoteSchema>>({
    resolver: zodResolver(addNoteSchema),
    defaultValues: { body: "", tag: "" }
  });

  const onSubmit = (data: z.infer<typeof addNoteSchema>) => {
    createNote.mutate({ 
      data: { body: data.body, tag: data.tag, author: "patient" } 
    }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListNotesQueryKey() });
        toast({ title: "Note saved", description: "Your clinical note has been recorded." });
        form.reset();
      },
      onError: () => toast({ title: "Error", description: "Failed to save note.", variant: "destructive" })
    });
  };

  const handleDelete = (id: number) => {
    deleteNote.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListNotesQueryKey() });
        toast({ title: "Note deleted" });
      }
    });
  };

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;

  return (
    <div className="space-y-8 animate-in fade-in duration-500 max-w-4xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-serif font-medium tracking-tight">Clinical Notes</h1>
        <p className="text-muted-foreground">Chronological log of appointments, symptoms, and observations.</p>
      </div>

      <Card className="border-border/60 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> New Entry
          </CardTitle>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField control={form.control} name="body" render={({ field }) => (
                <FormItem>
                  <FormControl><Textarea placeholder="Describe symptoms, doctor feedback, or general health observations..." className="min-h-32 resize-y" {...field} /></FormControl>
                  <FormMessage />
                </FormItem>
              )} />
              <div className="flex gap-4 items-end">
                <FormField control={form.control} name="tag" render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel>Tag (Optional)</FormLabel>
                    <FormControl><Input placeholder="e.g. Cardiology, Symptoms" {...field} /></FormControl>
                  </FormItem>
                )} />
                <Button type="submit" disabled={createNote.isPending} className="w-32">
                  {createNote.isPending ? "Saving..." : "Save Note"}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {notes?.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground border rounded-lg border-dashed">
            No clinical notes recorded yet.
          </div>
        ) : (
          notes?.map(note => (
            <Card key={note.id} className="border-border/60 shadow-sm">
              <CardContent className="p-6">
                <div className="flex justify-between items-start mb-4">
                  <div className="flex items-center gap-3">
                    <div className={`p-2 rounded-full ${note.author === 'clinician' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'}`}>
                      {note.author === 'clinician' ? <Stethoscope className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                    </div>
                    <div>
                      <div className="font-medium capitalize text-sm">{note.author}</div>
                      <div className="text-xs text-muted-foreground">{new Date(note.createdAt).toLocaleString()}</div>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-danger" onClick={() => handleDelete(note.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="whitespace-pre-wrap text-foreground/90 leading-relaxed mb-4">
                  {note.body}
                </div>
                {note.tag && (
                  <div className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 border-transparent bg-secondary text-secondary-foreground">
                    {note.tag}
                  </div>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
