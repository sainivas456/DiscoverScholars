import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/hooks/useAuth";
import { useTopicsCatalog } from "@/hooks/usePapers";

const DOMAIN_META: Record<string, { icon: string; description: string }> = {
  "Machine Learning": {
    icon: "🧠",
    description: "Deep learning, foundation models, optimization, and representation learning.",
  },
  "Natural Language Processing": {
    icon: "💬",
    description: "Transformers, large language models, reasoning, and retrieval-augmented NLP.",
  },
  "Computer Vision": {
    icon: "👁️",
    description: "Visual recognition, segmentation, diffusion models, and 3D scene understanding.",
  },
  "Graph Neural Networks": {
    icon: "🕸️",
    description: "Message passing, knowledge graphs, node embeddings, and citation network ML.",
  },
  "Quantum Computing": {
    icon: "⚛️",
    description: "Quantum algorithms, qubits, variational circuits, and fault-tolerant error correction.",
  },
  Bioinformatics: {
    icon: "🧬",
    description: "Single-cell RNA sequencing, genomics, protein folding, and computational biology.",
  },
  Neuroscience: {
    icon: "🔬",
    description: "Neural circuits, fMRI connectomics, synaptic plasticity, and brain dynamics.",
  },
  "Climate Science": {
    icon: "🌍",
    description: "Earth system modeling, climate forecasting, carbon mitigation, and sustainability.",
  },
  "Robotics and Autonomous Systems": {
    icon: "🤖",
    description: "Embodied AI, motion planning, robotic manipulation, and autonomous navigation.",
  },
  "Cybersecurity and Privacy": {
    icon: "🛡️",
    description: "Cryptography, intrusion detection, adversarial robustness, and privacy-preserving systems.",
  },
  "Data Science and Databases": {
    icon: "🗄️",
    description: "Query optimization, vector databases, lakehouses, and distributed data systems.",
  },
  "Human-Computer Interaction": {
    icon: "🖥️",
    description: "Usability, human-AI collaboration, interactive interfaces, accessibility, and XR.",
  },
  "Software Engineering": {
    icon: "⚙️",
    description: "Program analysis, automated testing, LLM code generation, and software verification.",
  },
  "Materials and Computational Physics": {
    icon: "🧪",
    description: "Density functional theory, interatomic potentials, and computational materials discovery.",
  },
  "Medicine and Health Informatics": {
    icon: "🩺",
    description: "Clinical prediction, electronic health records, medical AI, and diagnostic systems.",
  },
  "Mathematics and Statistics": {
    icon: "📐",
    description: "Statistical inference, convex optimization, probability theory, and causal modeling.",
  },
};

const Onboarding: React.FC = () => {
  const [step, setStep] = useState<"welcome" | "stations">("welcome");
  const [selectedStations, setSelectedStations] = useState<string[]>([]);
  const navigate = useNavigate();
  const { user, hasCompletedOnboarding, hasSelectedTopics, updateOnboarding, isSubmitting } =
    useAuth();
  const { data: catalog } = useTopicsCatalog();

  useEffect(() => {
    if (hasCompletedOnboarding && hasSelectedTopics) {
      navigate("/dashboard", { replace: true });
    } else if (hasCompletedOnboarding && !hasSelectedTopics) {
      navigate("/topic-selection", { replace: true });
    }
  }, [hasCompletedOnboarding, hasSelectedTopics, navigate]);

  useEffect(() => {
    if (user?.stations.length) {
      setSelectedStations(user.stations);
    }
  }, [user]);

  const toggleStation = (domain: string) => {
    setSelectedStations((prev) =>
      prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]
    );
  };

  const handleContinue = async () => {
    if (selectedStations.length < 2) return;
    await updateOnboarding({
      stations: selectedStations,
      has_completed_onboarding: true,
      has_selected_topics: false,
    });
    navigate("/topic-selection");
  };

  const domains = catalog?.domains ?? Object.keys(DOMAIN_META).map((domain) => ({
    domain,
    paper_count: 0,
    top_tags: [],
  }));

  return (
    <div className="min-h-screen hero-gradient py-12 px-4">
      <div className="container max-w-4xl">
        <div className="w-full mb-8">
          <div className="h-2 w-full bg-gray-200 rounded-full overflow-hidden">
            <div
              className="h-2 bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] transition-all duration-500"
              style={{ width: step === "welcome" ? "20%" : "60%" }}
            />
          </div>
          <div className="flex justify-between mt-2 text-xs text-muted-foreground font-medium">
            <span className={step === "welcome" ? "text-primary" : ""}>1. Welcome</span>
            <span className={step === "stations" ? "text-primary" : ""}>
              2. Broad Research Stations
            </span>
            <span>3. Focus Tags</span>
          </div>
        </div>

        <div className="bg-white/90 backdrop-blur-sm rounded-xl p-8 shadow-lg border">
          {step === "welcome" ? (
            <div className="text-center py-6">
              <h1 className="text-3xl font-bold mb-4 gradient-text">
                Welcome to DiscoverScholars{user?.name ? `, ${user.name}` : ""}
              </h1>
              <p className="text-lg mb-8 text-muted-foreground max-w-2xl mx-auto">
                First, pick the broad <strong>Research Stations</strong> you want on your Dashboard
                (like curated mixes). Next, you&apos;ll fine-tune granular focus tags extracted
                directly from our real OpenAlex corpus.
              </p>
              <Button
                size="lg"
                onClick={() => setStep("stations")}
                className="group bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90"
              >
                Choose My Stations{" "}
                <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </Button>
            </div>
          ) : (
            <div>
              <div className="text-center mb-6">
                <h2 className="text-2xl font-bold gradient-text mb-2">
                  Step 1: Select Your Research Stations
                </h2>
                <p className="text-sm text-muted-foreground">
                  Choose at least <strong>2 domains</strong> to build your Dashboard stations (
                  {selectedStations.length} selected).
                </p>
              </div>

              <div className="grid md:grid-cols-2 gap-4 mb-8">
                {domains.map(({ domain, paper_count }) => {
                  const meta = DOMAIN_META[domain] ?? {
                    icon: "📚",
                    description: `Research papers and citation clusters in ${domain}.`,
                  };
                  const selected = selectedStations.includes(domain);
                  return (
                    <Card
                      key={domain}
                      onClick={() => toggleStation(domain)}
                      className={`p-4 cursor-pointer transition-all ${
                        selected
                          ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary"
                          : "hover:border-gray-300 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="text-2xl">{meta.icon}</div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-semibold text-base">{domain}</h3>
                            {selected ? (
                              <span className="rounded-full bg-primary text-white p-1 shrink-0">
                                <Check className="h-3.5 w-3.5" />
                              </span>
                            ) : (
                              paper_count > 0 && (
                                <Badge variant="secondary" className="text-[11px] font-normal">
                                  {paper_count} papers
                                </Badge>
                              )
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {meta.description}
                          </p>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>

              <div className="flex justify-between">
                <Button variant="outline" onClick={() => setStep("welcome")}>
                  <ArrowLeft className="mr-2 w-4 h-4" /> Back
                </Button>
                <Button
                  onClick={handleContinue}
                  disabled={selectedStations.length < 2 || isSubmitting}
                  className="bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] hover:opacity-90"
                >
                  {isSubmitting ? "Saving..." : "Next: Fine-Tune Focus Tags"}
                  <ArrowRight className="ml-2 w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
