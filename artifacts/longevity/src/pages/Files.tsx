import { useEffect, useRef, useState } from "react";
import { useListFiles, useRegisterFile, useDeleteFile, getListFilesQueryKey, getListBiomarkerReadingsQueryKey, getListMedicationsQueryKey, getGetDashboardSummaryQueryKey, getGetLatestBiomarkersQueryKey } from "@workspace/api-client-react";
import { ObjectUploader } from "@workspace/object-storage-web";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { FileText, FileImage, AlertCircle, CheckCircle2, Loader2, UploadCloud, Trash2, Beaker, Pill } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export default function Files() {
  const { data: files, isLoading } = useListFiles();
  const registerFile = useRegisterFile();
  const deleteFile = useDeleteFile();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [kind, setKind] = useState("AUTO");
  // Maps Uppy file id -> objectPath returned by our presign endpoint, so we can
  // register each completed upload with the API after Uppy finishes the PUT.
  const objectPathByFileId = useRef<Map<string, string>>(new Map());

  // Poll while any file is still processing so the UI reflects extraction
  // results (and dependent biomarker/medication queries refresh) without a manual reload.
  useEffect(() => {
    const anyProcessing = files?.some((f) => f.status === "PROCESSING" || f.status === "PENDING");
    if (!anyProcessing) return;
    const t = setInterval(() => {
      queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListBiomarkerReadingsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetLatestBiomarkersQueryKey() });
      queryClient.invalidateQueries({ queryKey: getListMedicationsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    }, 4000);
    return () => clearInterval(t);
  }, [files, queryClient]);

  const extractedCounts = (file: { extractedJson?: string | null }) => {
    if (!file.extractedJson) return { biomarkers: 0, supplements: 0, medications: 0 };
    try {
      const parsed = JSON.parse(file.extractedJson) as { biomarkers?: unknown[]; medications?: { kind?: string }[] };
      const biomarkers = Array.isArray(parsed.biomarkers) ? parsed.biomarkers.length : 0;
      const meds = Array.isArray(parsed.medications) ? parsed.medications : [];
      const supplements = meds.filter((m) => m.kind === "SUPPLEMENT").length;
      const medications = meds.filter((m) => m.kind === "MEDICATION").length;
      return { biomarkers, supplements, medications };
    } catch {
      return { biomarkers: 0, supplements: 0, medications: 0 };
    }
  };

  const handleDelete = (id: number) => {
    deleteFile.mutate({ id }, {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
        toast({ title: "File deleted", description: "The document has been removed." });
      },
      onError: () => {
        toast({ title: "Error", description: "Could not delete file.", variant: "destructive" });
      }
    });
  };

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;

  const getStatusIcon = (status: string) => {
    switch(status) {
      case 'COMPLETE': return <CheckCircle2 className="h-4 w-4 text-success" />;
      case 'PROCESSING': return <Loader2 className="h-4 w-4 text-primary animate-spin" />;
      case 'FAILED': return <AlertCircle className="h-4 w-4 text-danger" />;
      default: return <Loader2 className="h-4 w-4 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: string) => {
    switch(status) {
      case 'COMPLETE': return <Badge variant="outline" className="bg-success/10 text-success border-success/20">Extracted</Badge>;
      case 'PROCESSING': return <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">Processing...</Badge>;
      case 'FAILED': return <Badge variant="outline" className="bg-danger/10 text-danger border-danger/20">Failed</Badge>;
      default: return <Badge variant="outline">Pending</Badge>;
    }
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-serif font-medium tracking-tight">Document Repository</h1>
        <p className="text-muted-foreground">Labs, scans, and reports with automatic data extraction.</p>
      </div>

      <Card className="border-border/60 shadow-sm bg-card/50">
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-primary" /> Drop a Batch of Files
          </CardTitle>
          <CardDescription>
            Drop blood tests, supplement labels, scans, and clinical letters all at once. The AI inspects each file,
            extracts biomarker values and medications/supplements, and saves them to the appropriate fields automatically.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="max-w-xs">
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger data-testid="file-kind-select">
                <SelectValue placeholder="Document Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AUTO">Auto-detect (recommended)</SelectItem>
                <SelectItem value="BLOOD_TEST">Blood Test Results</SelectItem>
                <SelectItem value="SUPPLEMENT_LABEL">Supplement Label</SelectItem>
                <SelectItem value="SCAN">Imaging / Scan</SelectItem>
                <SelectItem value="REPORT">Clinical Report</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-2">
              Pick a type only if you want to force the model. Auto-detect handles mixed batches.
            </p>
          </div>
          
          <div className="w-full">
            <ObjectUploader
              maxNumberOfFiles={50}
              maxFileSize={52428800}
              onGetUploadParameters={async (file) => {
                const res = await fetch("/api/storage/uploads/request-url", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    name: file.name,
                    size: file.size,
                    contentType: file.type,
                  }),
                });
                if (!res.ok) {
                  throw new Error(`Failed to request upload URL: ${res.status}`);
                }
                const { uploadURL, objectPath } = await res.json();
                // Stash objectPath keyed by Uppy file id so we can look it up
                // in onComplete after the PUT finishes.
                objectPathByFileId.current.set(file.id, objectPath);
                return {
                  method: "PUT",
                  url: uploadURL,
                  headers: { "Content-Type": file.type || "application/octet-stream" },
                };
              }}
              onComplete={async (result) => {
                const uploads = result.successful;
                if (!uploads || uploads.length === 0) {
                  if (result.failed && result.failed.length > 0) {
                    toast({
                      title: "Upload failed",
                      description: `${result.failed.length} file(s) failed to upload.`,
                      variant: "destructive",
                    });
                  }
                  return;
                }

                let registered = 0;
                let failed = 0;
                for (const upload of uploads) {
                  const objPath = objectPathByFileId.current.get(upload.id);
                  if (!objPath) {
                    failed++;
                    continue;
                  }
                  try {
                    await registerFile.mutateAsync({
                      data: {
                        name: upload.name || "Unknown File",
                        contentType: upload.type || "application/octet-stream",
                        objectPath: objPath,
                        kind: kind,
                        sizeBytes: upload.size,
                      },
                    });
                    registered++;
                  } catch (err) {
                    failed++;
                  } finally {
                    objectPathByFileId.current.delete(upload.id);
                  }
                }

                queryClient.invalidateQueries({ queryKey: getListFilesQueryKey() });
                if (registered > 0) {
                  toast({
                    title: `${registered} file${registered === 1 ? "" : "s"} uploaded`,
                    description: "AI extraction has started. Biomarkers and supplements will appear in their pages within a few seconds.",
                  });
                }
                if (failed > 0) {
                  toast({
                    title: "Some uploads failed",
                    description: `${failed} file${failed === 1 ? "" : "s"} could not be registered.`,
                    variant: "destructive",
                  });
                }
              }}
            >
              <Button variant="outline" className="w-full h-32 border-dashed border-2 flex flex-col items-center justify-center gap-2 hover:bg-accent/50 hover:text-accent-foreground text-muted-foreground transition-colors" data-testid="file-drop-zone">
                <UploadCloud className="h-7 w-7" />
                <span className="font-medium">Drag a batch of files here</span>
                <span className="text-xs">PDF lab reports, supplement label photos, and scans — all at once</span>
              </Button>
            </ObjectUploader>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {files?.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground border rounded-lg border-dashed">
            No files uploaded yet.
          </div>
        ) : (
          files?.map(file => (
            <Card key={file.id} className="border-border/60 shadow-sm overflow-hidden group">
              <CardContent className="p-0">
                <div className="flex flex-col md:flex-row border-b border-border/40">
                  <div className="flex-1 p-5 flex items-start gap-4">
                    <div className="bg-primary/10 p-3 rounded-lg text-primary mt-1">
                      {file.contentType.includes('image') ? <FileImage className="h-6 w-6" /> : <FileText className="h-6 w-6" />}
                    </div>
                    <div className="flex-1">
                      <div className="flex justify-between items-start">
                        <h4 className="font-medium text-base truncate max-w-sm pr-4" title={file.name}>{file.name}</h4>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="h-8 w-8 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:text-danger -mt-1 -mr-1" 
                          onClick={() => handleDelete(file.id)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex items-center gap-3 mt-1.5 text-sm text-muted-foreground">
                        <span className="uppercase tracking-wider text-xs font-semibold">{file.kind.replace('_', ' ')}</span>
                        <span>•</span>
                        <span>{new Date(file.createdAt).toLocaleDateString()}</span>
                        <span>•</span>
                        <span>{file.sizeBytes ? (file.sizeBytes / 1024 / 1024).toFixed(2) + ' MB' : '--'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="p-5 md:border-l border-border/40 flex items-center justify-between md:justify-center md:w-48 bg-muted/20">
                    <div className="flex items-center gap-2">
                      {getStatusIcon(file.status)}
                      {getStatusBadge(file.status)}
                    </div>
                  </div>
                </div>
                
                {file.status === 'COMPLETE' && file.extractedSummary && (() => {
                  const counts = extractedCounts(file);
                  const total = counts.biomarkers + counts.supplements + counts.medications;
                  return (
                    <div className="p-5 bg-muted/10 text-sm space-y-3">
                      <h5 className="font-medium text-foreground/80">AI Extraction Summary</h5>
                      <p className="text-muted-foreground leading-relaxed">
                        {file.extractedSummary}
                      </p>
                      {total > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {counts.biomarkers > 0 && (
                            <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 gap-1">
                              <Beaker className="h-3 w-3" /> {counts.biomarkers} biomarker{counts.biomarkers === 1 ? "" : "s"} saved
                            </Badge>
                          )}
                          {counts.supplements > 0 && (
                            <Badge variant="outline" className="bg-success/5 text-success border-success/20 gap-1">
                              <Pill className="h-3 w-3" /> {counts.supplements} supplement{counts.supplements === 1 ? "" : "s"} saved
                            </Badge>
                          )}
                          {counts.medications > 0 && (
                            <Badge variant="outline" className="bg-warning/5 text-warning border-warning/20 gap-1">
                              <Pill className="h-3 w-3" /> {counts.medications} medication{counts.medications === 1 ? "" : "s"} saved
                            </Badge>
                          )}
                        </div>
                      )}
                      <div className="pt-1 flex gap-3">
                        <Button variant="outline" size="sm" asChild>
                          <a href={`/api/storage${file.objectPath}`} target="_blank" rel="noreferrer">View Original</a>
                        </Button>
                      </div>
                    </div>
                  );
                })()}

                {file.status === 'FAILED' && file.errorMessage && (
                  <div className="p-5 bg-danger/5 text-sm text-danger">
                    <h5 className="font-medium mb-1">Extraction Failed</h5>
                    <p>{file.errorMessage}</p>
                    <div className="mt-4 flex gap-3">
                      <Button variant="outline" size="sm" asChild className="text-foreground border-border/40 hover:bg-muted/50">
                        <a href={`/api/storage${file.objectPath}`} target="_blank" rel="noreferrer">View Original Anyway</a>
                      </Button>
                    </div>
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
