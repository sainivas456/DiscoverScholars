
# DiscoverScholars: Data Architecture Documentation

## Core Data Entities

### 1. Users
- **Researchers**: Academic researchers with verified credentials
- **General Users**: Students, industry professionals, and other research consumers
- **Properties**: ID, name, email, password (hashed), user type, institution, title, interests, join date

### 2. Papers
- Primary research content entity
- **Properties**: ID, title, authors, abstract, publication date, venue, DOI, citations count, full text
- **Metadata**: Keywords, topics, discipline classifications
- **Embeddings**:
  - BERT embeddings for semantic search
  - TF-IDF vectors for keyword matching
  - Paper2Vec representations for similarity matching
  - Contextual embeddings for personalized recommendations

### 3. Citation Networks
- Graph representation of how papers cite each other
- **Properties**: Source paper ID, target paper ID, citation context, citation sentiment
- Used for: Citation analysis, influence tracking, research trend identification
- Stored as: Adjacency lists and sparse matrix representations
- **Computed metrics**: Citation PageRank, authority scores, h-index contributions

### 4. Co-authorship Graphs
- Network of researcher collaborations
- **Properties**: Author pairs, collaboration frequency, research domains
- Used for: Collaboration recommendations, research community detection
- **Algorithms**: Community detection, centrality measures

### 5. Topic Models
- Hierarchical categorization of research domains
- **Properties**: Topic ID, name, parent topics, related topics, trending score
- **Usage**: Paper classification, interest targeting, trend analysis
- **Implementation**: LDA topic models with hierarchical structure

### 6. User Interactions
- Record of user engagement with content
- **Types**: Views, bookmarks, citations, downloads, shares
- **Properties**: User ID, paper ID, interaction type, timestamp, context
- Used for: Personalization, recommendation, engagement analytics

## Data Relationships

1. **User to Papers**: 
   - Authorship (researcher users)
   - Saved/bookmarked papers
   - Reading history

2. **User to Topics**:
   - Interest selections
   - Expertise areas (researchers)
   - Browsing patterns

3. **Papers to Topics**:
   - Primary and secondary topic classifications
   - Topic distribution vectors

4. **Papers to Papers**:
   - Citation relationships
   - Semantic similarity scores
   - "Frequently viewed together" relationships

## Storage Architecture

1. **Relational Database**:
   - User accounts and profiles
   - Paper metadata
   - Explicit relationships

2. **Vector Database**:
   - Paper embeddings
   - Semantic search indexes
   - Similarity matching

3. **Graph Database**:
   - Citation networks
   - Co-authorship relationships
   - Research community structures

4. **Document Store**:
   - Full text of papers
   - Rich metadata
   - User-generated annotations

## Data Processing Pipeline

1. **Ingestion**:
   - Regular imports from academic databases
   - Web scraping of new publications
   - User uploads

2. **Processing**:
   - Text extraction and cleaning
   - Metadata standardization
   - Duplicate detection

3. **Enrichment**:
   - Entity recognition (authors, institutions)
   - Topic classification
   - Embedding generation
   - Citation extraction

4. **Indexing**:
   - Search optimization
   - Recommendation preprocessing
   - Analytics aggregations

## Data Security and Privacy

1. **Access Control**:
   - Role-based permissions
   - Ownership validation
   - API authentication

2. **Data Protection**:
   - Encryption at rest and in transit
   - Personal data minimization
   - Compliance with academic data usage policies

3. **User Consent**:
   - Granular permissions for data collection
   - Transparent usage policies
   - Data export capabilities
