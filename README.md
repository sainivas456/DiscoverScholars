
# DiscoverScholars Backend

This is the backend for the DiscoverScholars application, a platform for discovering and exploring academic papers.

## Project Structure

```
backend/
├── alembic/                  # Database migrations
├── app/
│   ├── db/                   # Database models and connection
│   ├── routers/              # API routes
│   ├── schemas/              # Pydantic schemas
│   ├── services/             # Business logic services
│   └── main.py               # FastAPI application
├── models/                   # ML models and data
├── notebooks/                # Jupyter notebooks for data processing
├── scripts/                  # Utility scripts
├── tests/                    # Tests
├── create_tables.py          # Create database tables
├── db.sql                    # SQL schema
├── init_db.py                # Initialize database
├── setup_backend.py          # Setup script
└── requirements.txt          # Python dependencies
```

## Setup Instructions

### Prerequisites

- Python 3.8+
- PostgreSQL 12+
- pip

### 1. Clone the repository

```bash
git clone https://github.com/yourusername/discoverscholars.git
cd discoverscholars/backend
```

### 2. Set up environment variables

Create a `.env` file in the backend directory with the following variables:

```
DATABASE_URL=postgresql://username:password@localhost:5432/discoverdb
JWT_SECRET_KEY=your_secret_key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
MODELS_DIR=models
```

Replace `username` and `password` with your PostgreSQL credentials.

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Initialize the database and load data

Run the setup script to initialize the database, create tables, and load data:

```bash
python setup_backend.py
```

This script will:
- Install required packages
- Initialize the database with the schema from `db.sql`
- Create tables using SQLAlchemy models
- Ingest data from model files into the database
- Verify the setup

If you want to run specific steps only, use these arguments:

```bash
# Skip installing requirements
python setup_backend.py --skip-requirements

# Skip database initialization
python setup_backend.py --skip-db-init

# Skip table creation
python setup_backend.py --skip-tables

# Skip data ingestion
python setup_backend.py --skip-data

# Only verify setup
python setup_backend.py --verify-only
```

### 5. Start the server

```bash
cd ..  # Go back to the repository root
uvicorn backend.app.main:app --reload --host 0.0.0.0 --port 8000
```

Or use the provided run script:

```bash
bash backend/run.sh
```

## API Documentation

Once the server is running, you can access the API documentation at:

- Swagger UI: [http://localhost:8000/docs](http://localhost:8000/docs)
- ReDoc: [http://localhost:8000/redoc](http://localhost:8000/redoc)

## API Routes

The backend provides the following API routes:

- **Authentication**
  - POST `/api/auth/signup`: Register a new user
  - POST `/api/auth/login`: Log in a user
  - GET `/api/auth/user`: Get current user info

- **Papers**
  - GET `/api/papers`: Search for papers
  - GET `/api/papers/{paper_id}`: Get paper details
  - POST `/api/papers/{paper_id}/bookmark`: Bookmark/unbookmark a paper
  - GET `/api/papers/similar/{paper_id}`: Get similar papers
  - GET `/api/papers/recommend`: Get personalized paper recommendations

- **Users**
  - GET `/api/users/{user_id}`: Get user profile
  - PUT `/api/users/{user_id}`: Update user profile
  - GET `/api/users/{user_id}/bookmarks`: Get user's bookmarked papers

- **Analytics**
  - GET `/api/analytics/topic-trends`: Get topic trends
  - GET `/api/analytics/citation-growth`: Get citation growth over time
  - GET `/api/analytics/research-activity`: Get research activity data

- **Graph**
  - GET `/api/graph/citation`: Get citation graph data
  - GET `/api/graph/coauthorship`: Get co-authorship graph data

## Testing

Run tests with:

```bash
pytest
```

## Notebooks

The `notebooks/` directory contains Jupyter notebooks for data processing, model training, and analysis:

1. `Data_Extraction.ipynb`: Extract data from sources like OpenAlex, ArXiv, etc.
2. `Feature_Extraction.ipynb`: Extract features from paper text
3. `Graph_Construction.ipynb`: Build citation and co-authorship graphs
4. `Graph_Embeddings.ipynb`: Generate embeddings for authors using Node2Vec
5. `Recommendation_Engine.ipynb`: Build and evaluate recommendation models
6. `Seacrh_and_Similarity.ipynb`: Implement search and similarity functionality
7. `Model_Visualization.ipynb`: Visualize graphs and embeddings

Run these notebooks to regenerate model files if needed.
