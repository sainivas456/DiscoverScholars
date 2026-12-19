import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { useTopicsCatalog } from "@/hooks/usePapers";

const TopicSelection: React.FC = () => {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTag, setCustomTag] = useState("");
  const navigate = useNavigate();
  const { user, hasCompletedOnboarding, hasSelectedTopics, updateOnboarding, isSubmitting } =
    useAuth();
  const { data: catalog, isLoading } = useTopicsCatalog();

  useEffect(() => {
    if (!hasCompletedOnboarding) {
      navigate("/onboarding", { replace: true });
    } else if (hasSelectedTopics) {
      navigate("/dashboard", { replace: true });
    }
  }, [hasCompletedOnboarding, hasSelectedTopics, navigate]);

  const userStations = useMemo(() => user?.stations ?? [], [user]);

  const stationGroups = useMemo(() => {
    const all = catalog?.domains ?? [];
    if (userStations.length === 0) return all;
    const filtered = all.filter((d) => userStations.includes(d.domain));
    return filtered.length > 0 ? filtered : all;
  }, [catalog, userStations]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const addCustomTag = () => {
    const cleaned = customTag.trim();
    if (!cleaned) return;
    if (!selectedTags.includes(cleaned)) {
      setSelectedTags((prev) => [...prev, cleaned]);
    }
    setCustomTag("");
  };

  const handleFinish = async () => {
    if (selectedTags.length < 1) {
      toast({
        title: "Pick at least one focus tag",
        description: "Focus tags steer your semantic recommendations and station rankings.",
        variant: "destructive",
      });
      return;
    }

    await updateOnboarding({
      focus_tags: selectedTags,
      has_completed_onboarding: true,
      has_selected_topics: true,
    });
    toast({
      title: "Workspace personalized",
      description: `Saved ${selectedTags.length} focus tags to tune your recommendations.`,
    });
    navigate("/dashboard", { replace: true });
  };

  return (
    <div className="min-h-screen bg-gray-50 py-12 px-4">
      <div className="container max-w-4xl">
        <div className="w-full mb-8">
          <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
            <div className="h-2 bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] w-full transition-all" />
          </div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground font-medium">
            <span>1. Welcome</span>
            <span>2. Broad Research Stations</span>
            <span className="text-primary">3. Focus Tags</span>
          </div>
        </div>

        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold gradient-text mb-2">
            Step 2: Pick Granular Focus Tags
          </h1>
          <p className="text-sm text-muted-foreground max-w-2xl mx-auto">
            These real sub-topics are extracted from the OpenAlex papers inside your chosen
            stations. Select at least 1 tag (you can edit them anytime in your Profile).
          </p>
        </div>

        {isLoading ? (
          <div className="py-16 text-center text-muted-foreground">Loading corpus tags...</div>
        ) : (
          <div className="space-y-5 mb-8">
            {stationGroups.map((group) => (
              <Card key={group.domain}>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center justify-between">
                    <span>{group.domain}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {group.paper_count} indexed papers
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {group.top_tags.length > 0 ? (
                    group.top_tags.map((tag) => {
                      const active = selectedTags.includes(tag);
                      return (
                        <button
                          key={`${group.domain}-${tag}`}
                          type="button"
                          onClick={() => toggleTag(tag)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                            active
                              ? "bg-primary text-primary-foreground border-primary shadow-sm"
                              : "bg-white hover:bg-muted/60 text-foreground border-gray-200"
                          }`}
                        >
                          {active && <Check className="w-3.5 h-3.5" />}
                          {tag}
                        </button>
                      );
                    })
                  ) : (
                    <button
                      type="button"
                      onClick={() => toggleTag(group.domain)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border ${
                        selectedTags.includes(group.domain)
                          ? "bg-primary text-primary-foreground border-primary"
                          : "bg-white border-gray-200"
                      }`}
                    >
                      {group.domain}
                    </button>
                  )}
                </CardContent>
              </Card>
            ))}

            <Card>
              <CardContent className="pt-5">
                <p className="text-xs font-medium text-muted-foreground mb-2">
                  Add a custom research keyword (optional)
                </p>
                <div className="flex gap-2">
                  <Input
                    value={customTag}
                    onChange={(e) => setCustomTag(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCustomTag();
                      }
                    }}
                    placeholder="e.g., Retrieval-Augmented Generation, Topological Qubits"
                  />
                  <Button type="button" variant="outline" onClick={addCustomTag}>
                    Add Tag
                  </Button>
                </div>

                {selectedTags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-4">
                    <span className="text-xs text-muted-foreground mr-1 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-primary" /> Selected (
                      {selectedTags.length}):
                    </span>
                    {selectedTags.map((tag) => (
                      <Badge
                        key={tag}
                        variant="secondary"
                        className="cursor-pointer text-xs"
                        onClick={() => toggleTag(tag)}
                      >
                        {tag} ×
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        <div className="flex justify-center">
          <Button
            size="lg"
            onClick={handleFinish}
            disabled={selectedTags.length < 1 || isSubmitting}
            className="bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90 px-8"
          >
            {isSubmitting ? "Personalizing Workspace..." : "Launch Dashboard"}
            <ArrowRight className="ml-2 w-4 h-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

export default TopicSelection;
