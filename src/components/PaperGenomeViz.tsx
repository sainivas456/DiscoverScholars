import React from "react";
import { Cpu, Info, Loader2, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaperGenomeResponse } from "@/types/api";

interface PaperGenomeVizProps {
  genome: PaperGenomeResponse | undefined;
  isLoading: boolean;
  isEnhancing?: boolean;
  onEnhance?: () => void;
}

export const PaperGenomeViz: React.FC<PaperGenomeVizProps> = ({
  genome,
  isLoading,
  isEnhancing = false,
  onEnhance,
}) => {
  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-24 w-full rounded-xl" />
      </div>
    );
  }

  if (!genome) {
    return (
      <div className="p-8 border rounded-lg text-center text-muted-foreground">
        Paper Genome data could not be loaded for this paper.
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-base font-medium">Research DNA Structure</h3>
            {genome.source === "llm" ? (
              <Badge className="bg-indigo-600 hover:bg-indigo-600 text-xs gap-1">
                <Sparkles className="w-3 h-3" />
                AI Enhanced • {genome.model_name}
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-xs gap-1">
                <Cpu className="w-3 h-3" />
                Local NLP • {genome.model_name}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            Computed dynamically from this paper&apos;s abstract, concepts, and semantic embedding.
          </p>
        </div>

        {onEnhance && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant={genome.source === "llm" ? "outline" : "default"}
              onClick={onEnhance}
              disabled={isEnhancing || !genome.llm_available}
              title={
                genome.llm_available
                  ? `Synthesize deeper paper-specific genome using ${genome.llm_provider}`
                  : "Set LLM_PROVIDER=gemini|openai|ollama in .env to enable AI synthesis"
              }
            >
              {isEnhancing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  Synthesizing...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 mr-1.5" />
                  {genome.source === "llm" ? "Re-run AI Synthesis" : "Enhance Genome with AI"}
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {!genome.llm_available && genome.source === "local_nlp" && (
        <div className="mb-5 px-3.5 py-2.5 rounded-lg border bg-muted/40 text-xs text-muted-foreground flex items-center gap-2">
          <Info className="w-4 h-4 shrink-0 text-primary" />
          <span>
            Running 100% locally via semantic taxonomy scoring. Configure{" "}
            <code>LLM_PROVIDER=gemini</code>, <code>openai</code>, or local{" "}
            <code>ollama</code> in <code>.env</code> to enable on-demand AI synthesis.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {genome.categories.map((category) => (
          <Card key={category.name} className="p-4 hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-3">
              <h4 className="font-medium">{category.name}</h4>
              <span className="text-sm px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                {Math.round(category.score * 100)}%
              </span>
            </div>
            <div className="space-y-2.5">
              {category.attributes.map((attr) => (
                <div key={attr.name} className="group">
                  <div className="flex justify-between items-center text-sm mb-1 gap-2">
                    <span className="truncate">{attr.name}</span>
                    <span className="text-muted-foreground text-xs font-medium shrink-0">
                      {Math.round(attr.value * 100)}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-2 bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] rounded-full transition-all duration-500"
                      style={{ width: `${Math.round(attr.value * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

      <div className="p-4 border rounded-lg bg-gray-50/90">
        <h4 className="font-medium mb-2 text-sm">Genome Summary</h4>
        <p className="text-sm text-muted-foreground leading-relaxed">{genome.summary}</p>
      </div>
    </div>
  );
};
