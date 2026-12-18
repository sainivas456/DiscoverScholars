
# Backend ML Models

This directory contains trained machine learning models used by DiscoverScholars application.

## Directory Structure

- `/recommendation/` - Models for research paper recommendations
  - `collaborative_filtering.pkl` - Collaborative filtering model for personalized recommendations
  - `content_based.pkl` - Content-based model for topic similarity recommendations
  
- `/classification/` - Models for paper and researcher classification
  - `topic_classifier.pkl` - Classifier to assign papers to research topics
  - `researcher_relevance.pkl` - Model to determine researcher relevance to topics

- `/visualization/` - Models for visualization features
  - `paper_embedding.pkl` - Paper embedding model for visualization
  - `citation_graph.pkl` - Citation network analysis model

## Usage

To use these models in your application:

1. Load the model file using appropriate ML library (e.g., scikit-learn, PyTorch)
2. Preprocess input data to match model expectations
3. Make predictions using the model
4. Post-process results as needed

Example:
```python
import pickle

# Load a model
with open('recommendation/collaborative_filtering.pkl', 'rb') as f:
    model = pickle.load(f)
    
# Make predictions
recommendations = model.predict(user_id=123)
```

## Model Details

### Recommendation Models

- **Collaborative Filtering** - Matrix factorization model trained on user-paper interactions
  - Input: User ID
  - Output: Ranked list of paper IDs
  
- **Content-Based** - Vector similarity model based on paper features
  - Input: Paper features (topics, keywords)
  - Output: Similar papers

### Classification Models

- **Topic Classifier** - Multi-label classifier for research topics
  - Input: Paper abstract and metadata
  - Output: Topic probabilities
  
- **Researcher Relevance** - Regression model for researcher-topic alignment
  - Input: Researcher publication history
  - Output: Relevance scores per topic

## Maintenance

Models should be retrained periodically as new data becomes available. The training scripts are located in the `/training` directory.

For questions or issues with these models, contact the ML team.
