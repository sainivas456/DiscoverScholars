
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.db.database import get_db
from app.db.models import User, Paper
from app.schemas import GraphData, GraphNode, GraphLink
import json

router = APIRouter()

@router.get("/citation-network", response_model=GraphData)
async def get_citation_network(
    paper_id: Optional[str] = None,
    depth: int = Query(1, ge=1, le=3),
    db: Session = Depends(get_db)
):
    """
    Retrieve citation network for visualization
    
    If paper_id is provided, returns the citation network centered around that paper.
    Otherwise, returns a general citation network of popular papers.
    
    - depth: How many levels of citations to include (1-3)
    """
    try:
        # For demo purposes, generating a sample citation network
        # In production, this would query the Neo4j database
        
        # Sample nodes and links
        nodes = [
            GraphNode(id="1", label="Attention Is All You Need", type="paper", size=25, color="#4285F4"),
            GraphNode(id="2", label="BERT", type="paper", size=20, color="#4285F4"),
            GraphNode(id="3", label="GPT-3", type="paper", size=18, color="#4285F4"),
            GraphNode(id="4", label="ResNet", type="paper", size=15, color="#4285F4"),
            GraphNode(id="5", label="Transformer", type="topic", size=30, color="#0F9D58"),
            GraphNode(id="6", label="Computer Vision", type="topic", size=25, color="#0F9D58"),
            GraphNode(id="7", label="Ashish Vaswani", type="author", size=15, color="#DB4437"),
            GraphNode(id="8", label="Jacob Devlin", type="author", size=12, color="#DB4437")
        ]
        
        links = [
            GraphLink(source="1", target="2", value=5, type="cites"),
            GraphLink(source="2", target="3", value=3, type="cites"),
            GraphLink(source="3", target="1", value=2, type="cites"),
            GraphLink(source="4", target="1", value=1, type="cites"),
            GraphLink(source="1", target="5", value=1, type="has_topic"),
            GraphLink(source="2", target="5", value=1, type="has_topic"),
            GraphLink(source="3", target="5", value=1, type="has_topic"),
            GraphLink(source="4", target="6", value=1, type="has_topic"),
            GraphLink(source="7", target="1", value=1, type="authored"),
            GraphLink(source="8", target="2", value=1, type="authored")
        ]
        
        # If paper_id is provided, filter the network to include only related nodes
        if paper_id:
            # In production, this would be a more sophisticated traversal query
            pass
            
        return GraphData(nodes=nodes, links=links)
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating citation network: {str(e)}"
        )

@router.get("/author-collaboration", response_model=GraphData)
async def get_author_collaboration(
    author_name: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Retrieve author collaboration network for visualization
    """
    try:
        # For demo purposes, generating a sample collaboration network
        nodes = [
            GraphNode(id="a1", label="Geoffrey Hinton", type="author", size=25, color="#DB4437"),
            GraphNode(id="a2", label="Yann LeCun", type="author", size=23, color="#DB4437"),
            GraphNode(id="a3", label="Andrew Ng", type="author", size=20, color="#DB4437"),
            GraphNode(id="a4", label="Yoshua Bengio", type="author", size=22, color="#DB4437"),
            GraphNode(id="a5", label="Ian Goodfellow", type="author", size=18, color="#DB4437"),
            GraphNode(id="t1", label="Deep Learning", type="topic", size=30, color="#0F9D58"),
            GraphNode(id="t2", label="Neural Networks", type="topic", size=25, color="#0F9D58")
        ]
        
        links = [
            GraphLink(source="a1", target="a2", value=8, type="collaborates"),
            GraphLink(source="a1", target="a4", value=6, type="collaborates"),
            GraphLink(source="a2", target="a3", value=4, type="collaborates"),
            GraphLink(source="a3", target="a5", value=5, type="collaborates"),
            GraphLink(source="a4", target="a5", value=7, type="collaborates"),
            GraphLink(source="a1", target="t1", value=1, type="researches"),
            GraphLink(source="a2", target="t1", value=1, type="researches"),
            GraphLink(source="a3", target="t1", value=1, type="researches"),
            GraphLink(source="a4", target="t2", value=1, type="researches"),
            GraphLink(source="a5", target="t2", value=1, type="researches")
        ]
        
        # Filter by author if specified
        if author_name:
            # In production, this would filter based on the author name
            pass
            
        return GraphData(nodes=nodes, links=links)
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating author collaboration network: {str(e)}"
        )

@router.get("/topic-clusters", response_model=GraphData)
async def get_topic_clusters(db: Session = Depends(get_db)):
    """
    Retrieve topic clusters showing relationships between research topics
    """
    try:
        # For demo purposes, generating sample topic clusters
        nodes = [
            GraphNode(id="t1", label="Machine Learning", type="topic", size=35, color="#0F9D58"),
            GraphNode(id="t2", label="Deep Learning", type="topic", size=30, color="#0F9D58"),
            GraphNode(id="t3", label="Natural Language Processing", type="topic", size=28, color="#0F9D58"),
            GraphNode(id="t4", label="Computer Vision", type="topic", size=25, color="#0F9D58"),
            GraphNode(id="t5", label="Reinforcement Learning", type="topic", size=22, color="#0F9D58"),
            GraphNode(id="t6", label="Transformers", type="topic", size=20, color="#0F9D58"),
            GraphNode(id="t7", label="Graph Neural Networks", type="topic", size=18, color="#0F9D58"),
            GraphNode(id="t8", label="Federated Learning", type="topic", size=15, color="#0F9D58")
        ]
        
        links = [
            GraphLink(source="t1", target="t2", value=10, type="related"),
            GraphLink(source="t1", target="t3", value=8, type="related"),
            GraphLink(source="t1", target="t4", value=8, type="related"),
            GraphLink(source="t1", target="t5", value=7, type="related"),
            GraphLink(source="t2", target="t3", value=6, type="related"),
            GraphLink(source="t2", target="t4", value=6, type="related"),
            GraphLink(source="t2", target="t6", value=9, type="related"),
            GraphLink(source="t3", target="t6", value=10, type="related"),
            GraphLink(source="t4", target="t7", value=5, type="related"),
            GraphLink(source="t5", target="t7", value=4, type="related"),
            GraphLink(source="t1", target="t8", value=3, type="related")
        ]
            
        return GraphData(nodes=nodes, links=links)
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating topic clusters: {str(e)}"
        )

@router.get("/paper-similarity/{paper_id}", response_model=GraphData)
async def get_paper_similarity(
    paper_id: str,
    limit: int = Query(10, ge=5, le=50),
    db: Session = Depends(get_db)
):
    """
    Retrieve paper similarity network for a specific paper
    """
    # Check if paper exists
    paper = db.query(Paper).filter(Paper.id == paper_id).first()
    if not paper:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Paper not found"
        )
        
    try:
        # For demo purposes, generating sample paper similarity network
        paper_title = json.loads(paper.title) if isinstance(paper.title, str) else paper.title
        
        # Central node for the queried paper
        nodes = [GraphNode(
            id=paper_id,
            label=paper_title,
            type="paper",
            size=25,
            color="#4285F4"
        )]
        
        # Sample similar papers
        for i in range(1, min(limit + 1, 11)):  # At most 10 similar papers for demo
            nodes.append(GraphNode(
                id=f"s{i}",
                label=f"Similar Paper {i}",
                type="paper",
                size=15 - (i * 0.5),  # Decreasing size based on similarity
                color="#4285F4"
            ))
        
        # Links representing similarity
        links = [
            GraphLink(source=paper_id, target=f"s{i}", 
                     value=max(0.9 - (i * 0.08), 0.1),  # Decreasing similarity score
                     type="similar") 
            for i in range(1, min(limit + 1, 11))
        ]
            
        return GraphData(nodes=nodes, links=links)
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Error generating paper similarity network: {str(e)}"
        )
