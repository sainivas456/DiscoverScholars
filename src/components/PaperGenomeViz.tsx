
import React from 'react';
import { Card } from '@/components/ui/card';
import { Info } from 'lucide-react';

const genomeCategories = [
  {
    name: "Methodology",
    score: 0.89,
    attributes: [
      { name: "Deep Learning", value: 0.95 },
      { name: "Transformer Models", value: 0.92 },
      { name: "Self-Attention", value: 0.88 },
      { name: "Fine-tuning", value: 0.76 }
    ]
  },
  {
    name: "Applications",
    score: 0.72,
    attributes: [
      { name: "Text Classification", value: 0.85 },
      { name: "Named Entity Recognition", value: 0.68 },
      { name: "Machine Translation", value: 0.65 },
      { name: "Question Answering", value: 0.72 }
    ]
  },
  {
    name: "Evaluation",
    score: 0.81,
    attributes: [
      { name: "GLUE Benchmark", value: 0.86 },
      { name: "Statistical Analysis", value: 0.78 },
      { name: "Error Analysis", value: 0.79 },
      { name: "Ablation Studies", value: 0.82 }
    ]
  },
  {
    name: "Innovation",
    score: 0.77,
    attributes: [
      { name: "Novel Architecture", value: 0.70 },
      { name: "Efficiency Improvements", value: 0.81 },
      { name: "Transfer Learning", value: 0.85 },
      { name: "Multitask Learning", value: 0.73 }
    ]
  }
];

export const PaperGenomeViz = () => {
  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <div>
          <h3 className="text-base font-medium mb-1">Research DNA Structure</h3>
          <p className="text-sm text-muted-foreground">
            Highlighting key components and research attributes
          </p>
        </div>
        <div className="flex items-center text-xs text-muted-foreground">
          <Info className="w-4 h-4 mr-1" />
          <span>Hover over segments for details</span>
        </div>
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
        {genomeCategories.map((category, index) => (
          <Card key={index} className="p-4 hover:shadow-md transition-shadow">
            <div className="flex justify-between items-start mb-3">
              <h4 className="font-medium">{category.name}</h4>
              <span className="text-sm px-2 py-1 rounded-full bg-primary/10 text-primary font-medium">
                {(category.score * 100).toFixed(0)}%
              </span>
            </div>
            <div className="space-y-2">
              {category.attributes.map((attr, i) => (
                <div key={i} className="group">
                  <div className="flex justify-between items-center text-sm mb-1">
                    <span>{attr.name}</span>
                    <span className="text-muted-foreground">{(attr.value * 100).toFixed(0)}%</span>
                  </div>
                  <div className="w-full h-2 bg-gray-100 rounded-full">
                    <div 
                      className="h-2 bg-gradient-to-r from-[#9b87f5] to-[#1EAEDB] rounded-full transition-all duration-500 group-hover:from-[#7a5bf7] group-hover:to-[#0d8bbd]" 
                      style={{ width: `${attr.value * 100}%` }} 
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
      
      <div className="p-4 border rounded-lg bg-gray-50">
        <h4 className="font-medium mb-3">Genome Summary</h4>
        <p className="text-sm text-muted-foreground">
          This paper demonstrates strong methodological foundations in deep learning approaches 
          to NLP, with particular emphasis on transformer architectures and self-attention mechanisms. 
          The evaluation is rigorous, utilizing standardized benchmarks and detailed error analysis. 
          The innovative aspects focus on efficiency improvements and transfer learning applications.
        </p>
      </div>
    </div>
  );
};
