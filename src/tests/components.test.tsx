import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PaperGenomeViz } from "@/components/PaperGenomeViz";
import { ResearchCard } from "@/components/ResearchCard";
import type { PaperGenomeResponse, PaperSummary } from "@/types/api";

const samplePaper: PaperSummary = {
  id: "W9999",
  title: "Fault-Tolerant Quantum Error Correction with Surface Codes",
  abstract: "We present a stabilizer code framework for quantum error correction.",
  year: 2025,
  publication_date: "2025-03-01",
  citations: 420,
  primary_domain: "Quantum Computing",
  authors: ["Alice Quantum", "Bob Qubit"],
  topics: ["Quantum Error Correction", "Surface Codes"],
  venue: "Nature",
  doi: "10.1038/example",
  landing_url: "https://nature.com/example",
  pdf_url: "https://arxiv.org/pdf/2503.00001.pdf",
  is_bookmarked: true,
  relevance_score: 0.91,
};

const sampleGenome: PaperGenomeResponse = {
  paper_id: "W9999",
  source: "local_nlp",
  model_name: "all-MiniLM-L6-v2",
  generated_at: "2026-12-17T00:00:00Z",
  llm_available: false,
  llm_provider: "none",
  summary: "Quantum error correction synthesis grounded in stabilizer codes.",
  categories: [
    {
      name: "Methodology",
      score: 0.92,
      attributes: [{ name: "Quantum Error Correction & Fault Tolerance", value: 0.95 }],
    },
    {
      name: "Applications",
      score: 0.84,
      attributes: [{ name: "Quantum Algorithms & Cryptography", value: 0.86 }],
    },
    {
      name: "Evaluation",
      score: 0.81,
      attributes: [{ name: "Hardware & Physical Experiments", value: 0.83 }],
    },
    {
      name: "Innovation",
      score: 0.88,
      attributes: [{ name: "Noise Resilience & Reliability", value: 0.9 }],
    },
  ],
};

describe("DiscoverScholars core components", () => {
  it("renders ResearchCard with real domain, citations, and open access indicator", () => {
    const onToggle = vi.fn();
    render(
      <MemoryRouter>
        <ResearchCard paper={samplePaper} isSaved={true} onToggleSave={onToggle} />
      </MemoryRouter>
    );

    expect(
      screen.getByText("Fault-Tolerant Quantum Error Correction with Surface Codes")
    ).toBeInTheDocument();
    expect(screen.getByText("Quantum Computing")).toBeInTheDocument();
    expect(screen.getByText("Open Access PDF")).toBeInTheDocument();
    expect(screen.getByText("91% match")).toBeInTheDocument();
  });

  it("renders dynamic PaperGenomeViz with local NLP provenance and paper-specific pillars", () => {
    render(<PaperGenomeViz genome={sampleGenome} isLoading={false} />);

    expect(screen.getByText("Local NLP • all-MiniLM-L6-v2")).toBeInTheDocument();
    expect(
      screen.getByText("Quantum Error Correction & Fault Tolerance")
    ).toBeInTheDocument();
    expect(
      screen.getByText("Quantum error correction synthesis grounded in stabilizer codes.")
    ).toBeInTheDocument();
  });
});
