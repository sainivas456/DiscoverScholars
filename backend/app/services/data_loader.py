
import pickle
import os
import numpy as np
from pathlib import Path
import networkx as nx
import pandas as pd
from typing import Dict, Any, List, Optional

# Define the base path where models are stored
MODELS_DIR = Path("models")

class ModelService:
    _instance = None
    
    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(ModelService, cls).__new__(cls)
            cls._instance._initialize_models()
        return cls._instance
    
    def _initialize_models(self):
        """Load all models at startup"""
        self.models = {}
        self.papers_df = None
        self.authors_df = None
        
        try:
            # Load embeddings and models
            self.models["bert_embeddings"] = self._load_pickle("bert_embeddings.pkl")
            self.models["author_embeddings"] = self._load_pickle("author_embeddings.pkl")
            self.models["citation_graph"] = self._load_pickle("citation_graph.gpickle")
            self.models["paper_recs"] = self._load_pickle("paper_recs_bert.pkl")
            
            # Load dataframes
            self.papers_df = self._load_pickle("papers_df.pkl")
            self.authors_df = self._load_pickle("authors_df.pkl")
            
            print("Successfully loaded all models and data")
        except Exception as e:
            print(f"Error loading models: {str(e)}")
            # In production, you might want to raise an exception here
    
    def _load_pickle(self, filename: str) -> Any:
        """Load a pickle file from the models directory"""
        file_path = MODELS_DIR / filename
        if not file_path.exists():
            print(f"Warning: Model file {filename} not found")
            return None
        
        with open(file_path, 'rb') as f:
            return pickle.load(f)
    
    def get_paper_by_id(self, paper_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve paper details by ID"""
        if self.papers_df is None:
            return None
        
        paper = self.papers_df[self.papers_df['id'] == paper_id]
        if paper.empty:
            return None
        
        return paper.iloc[0].to_dict()
    
    def search_papers(self, query: str = None, topics: List[str] = None, 
                     year_range: List[int] = None, sort_by: str = 'relevance') -> List[Dict[str, Any]]:
        """Search papers based on filters"""
        if self.papers_df is None:
            return []
        
        filtered_df = self.papers_df.copy()
        
        # Apply filters
        if query:
            # Simple text search - in production use better text search
            filtered_df = filtered_df[
                filtered_df['title'].str.contains(query, case=False) | 
                filtered_df['abstract'].str.contains(query, case=False)
            ]
        
        if topics and len(topics) > 0:
            # Filter by topics
            filtered_df = filtered_df[filtered_df['topics'].apply(
                lambda x: any(topic in x for topic in topics)
            )]
        
        if year_range and len(year_range) == 2:
            # Filter by year range
            filtered_df = filtered_df[
                (filtered_df['year'] >= year_range[0]) & 
                (filtered_df['year'] <= year_range[1])
            ]
        
        # Sort results
        if sort_by == 'date':
            filtered_df = filtered_df.sort_values('year', ascending=False)
        elif sort_by == 'citations':
            filtered_df = filtered_df.sort_values('citations', ascending=False)
        
        # Convert to list of dicts
        return filtered_df.to_dict('records')
    
    def get_trending_papers(self) -> List[Dict[str, Any]]:
        """Get trending papers based on recent citations"""
        if self.papers_df is None:
            return []
        
        # In a real app, you would calculate trending based on citation velocity
        # Here we'll just sort by citations
        trending_df = self.papers_df.sort_values('citations', ascending=False).head(10)
        return trending_df.to_dict('records')
    
    def find_similar_papers(self, paper_id: str, top_n: int = 5) -> List[Dict[str, Any]]:
        """Find papers similar to the given paper"""
        if "bert_embeddings" not in self.models or self.papers_df is None:
            return []
        
        # Get paper index
        paper_idx = self.papers_df.index[self.papers_df['id'] == paper_id].tolist()
        if not paper_idx:
            return []
        
        paper_idx = paper_idx[0]
        paper_embedding = self.models["bert_embeddings"][paper_idx]
        
        # Calculate similarity with all papers
        similarities = []
        for idx, embedding in enumerate(self.models["bert_embeddings"]):
            if idx != paper_idx:
                # Use cosine similarity
                similarity = np.dot(paper_embedding, embedding) / (
                    np.linalg.norm(paper_embedding) * np.linalg.norm(embedding)
                )
                similarities.append((idx, similarity))
        
        # Sort by similarity and get top N
        similarities.sort(key=lambda x: x[1], reverse=True)
        similar_papers = []
        
        for idx, score in similarities[:top_n]:
            paper = self.papers_df.iloc[idx].to_dict()
            similar_papers.append({
                "paper": paper,
                "similarity_score": float(score)
            })
        
        return similar_papers
    
    def recommend_papers(self, user_id: str, user_interests: List[str], top_n: int = 10) -> List[Dict[str, Any]]:
        """Recommend papers based on user interests and past interactions"""
        if self.papers_df is None:
            return []
            
        # In a real app, you would use your recommendation model
        # Here we'll use a simple approach based on topics
        recommended_papers = []
        
        if user_interests and len(user_interests) > 0:
            for interest in user_interests:
                matching_papers = self.papers_df[
                    self.papers_df['topics'].apply(lambda x: interest in x if x else False)
                ]
                recommended_papers.extend(matching_papers.to_dict('records'))
        
        # Remove duplicates and sort by citations
        if recommended_papers:
            # Remove duplicates by creating a dict with paper_id as key
            unique_papers = {p['id']: p for p in recommended_papers}
            recommended_papers = list(unique_papers.values())
            # Sort by citations
            recommended_papers.sort(key=lambda x: x['citations'], reverse=True)
            
        return recommended_papers[:top_n]
    
    def get_citation_graph(self, paper_id: str = None, depth: int = 1) -> Dict[str, Any]:
        """Get citation graph for visualization"""
        if "citation_graph" not in self.models:
            return {"nodes": [], "links": []}
        
        graph = self.models["citation_graph"]
        
        if paper_id and paper_id in graph:
            # Extract subgraph around the paper_id
            nodes_to_include = {paper_id}
            
            # Add neighbors up to specified depth
            current_nodes = {paper_id}
            for _ in range(depth):
                next_nodes = set()
                for node in current_nodes:
                    if node in graph:
                        next_nodes.update(list(graph.neighbors(node)))
                current_nodes = next_nodes
                nodes_to_include.update(next_nodes)
            
            # Extract subgraph
            subgraph = graph.subgraph(list(nodes_to_include))
        else:
            # Return first N nodes for overview
            subgraph = graph.subgraph(list(graph.nodes())[:100])
        
        # Convert to nodes and links
        nodes = []
        for node in subgraph.nodes():
            paper = self.get_paper_by_id(node)
            if paper:
                nodes.append({
                    "id": node,
                    "name": paper.get("title", "Unknown"),
                    "type": "paper",
                    "data": {
                        "year": paper.get("year"),
                        "citations": paper.get("citations", 0)
                    }
                })
        
        links = []
        for source, target in subgraph.edges():
            links.append({
                "source": source,
                "target": target,
                "type": "cites",
                "weight": 1.0
            })
        
        return {"nodes": nodes, "links": links}
