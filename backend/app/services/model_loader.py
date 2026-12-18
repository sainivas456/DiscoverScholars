
"""
Model Loader Service for DiscoverScholars

Handles loading and caching ML models with proper error handling and fallbacks.
"""

import os
import pickle
import time
import logging
import numpy as np
import networkx as nx
from pathlib import Path
from typing import Dict, Any, List, Optional, Tuple
from datetime import datetime

# Configure logging
logger = logging.getLogger(__name__)

class ModelLoader:
    """Service to load and manage ML models"""
    
    _instance = None
    
    def __new__(cls):
        """Singleton pattern to ensure model is loaded only once"""
        if cls._instance is None:
            cls._instance = super(ModelLoader, cls).__new__(cls)
            cls._instance._initialized = False
        return cls._instance
    
    def __init__(self):
        """Initialize model loader with caching"""
        if not self._initialized:
            self._models = {}
            self._model_load_time = {}
            self._model_dir = os.getenv("MODELS_DIR", "models")
            self._cache_expiry = 3600  # 1 hour cache time by default
            self._initialization_errors = []
            
            # Configure paths
            self.configure_model_paths()
            
            # Initialize models immediately
            self.initialize_models()
            
            self._initialized = True
    
    def configure_model_paths(self):
        """Configure file paths for model files"""
        # Define model file paths based on MODELS_DIR
        self._model_paths = {
            "bert_nn": os.path.join(self._model_dir, "bert_nn.pkl"),
            "tfidf_nn": os.path.join(self._model_dir, "tfidf_nn.pkl"),
            "paper_id_to_index": os.path.join(self._model_dir, "paper_id_to_index.pkl"),
            "paper_recs": os.path.join(self._model_dir, "paper_recs_bert.pkl"),
            "bert_embeddings": os.path.join(self._model_dir, "bert_embeddings.pkl"),
            "citation_graph": os.path.join(self._model_dir, "citation_graph.gpickle"),
            "author_embeddings": os.path.join(self._model_dir, "author_embeddings.pkl"),
            "papers_df": os.path.join(self._model_dir, "papers_df.pkl"),
            "authors_df": os.path.join(self._model_dir, "authors_df.pkl"),
        }
        
        # Log model directory
        logger.info(f"Using models directory: {os.path.abspath(self._model_dir)}")
    
    def initialize_models(self):
        """Initialize and load all models"""
        # Record start time for performance tracking
        start_time = time.time()
        
        # Try to load each model
        required_models = ["paper_recs", "bert_embeddings"]
        for model_name in self._model_paths:
            try:
                self.get_model(model_name)
                logger.info(f"Successfully loaded model: {model_name}")
            except Exception as e:
                error_msg = f"Error loading model {model_name}: {str(e)}"
                self._initialization_errors.append(error_msg)
                logger.error(error_msg)
                
                # If it's a required model, log a more severe message
                if model_name in required_models:
                    logger.critical(f"Failed to load required model: {model_name} - some functionality will be unavailable")
        
        # Log initialization completion
        load_time = time.time() - start_time
        logger.info(f"Model initialization completed in {load_time:.2f} seconds")
        
        # Log status of initialization
        if not self._initialization_errors:
            logger.info("All models loaded successfully")
        else:
            logger.warning(f"Model initialization completed with {len(self._initialization_errors)} errors")
    
    def get_model(self, model_name: str) -> Any:
        """
        Get a model by name
        
        Args:
            model_name: Name of the model to load
            
        Returns:
            The loaded model object
            
        Raises:
            ValueError: If the model name is unknown
            FileNotFoundError: If the model file doesn't exist
            Exception: For any other loading errors
        """
        # Check if model exists in cache and is not expired
        current_time = time.time()
        if (model_name in self._models and model_name in self._model_load_time and
                current_time - self._model_load_time[model_name] < self._cache_expiry):
            return self._models[model_name]
        
        # Check if model path is valid
        if model_name not in self._model_paths:
            raise ValueError(f"Unknown model: {model_name}")
        
        model_path = self._model_paths[model_name]
        
        # Check if file exists
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Model file not found: {model_path}")
        
        # Load model
        try:
            with open(model_path, "rb") as f:
                self._models[model_name] = pickle.load(f)
                self._model_load_time[model_name] = current_time
                return self._models[model_name]
        except Exception as e:
            logger.error(f"Error loading model {model_name} from {model_path}: {str(e)}")
            raise
    
    def get_initialization_status(self) -> Dict[str, Any]:
        """
        Get the status of model initialization
        
        Returns:
            dict: Status information including successful and failed models
        """
        status = {
            "initialized": self._initialized,
            "models_loaded": len(self._models),
            "total_models": len(self._model_paths),
            "initialization_time": datetime.fromtimestamp(
                min(self._model_load_time.values())) if self._model_load_time else None,
            "errors": self._initialization_errors
        }
        return status
    
    def reset_cache(self, model_name: Optional[str] = None):
        """
        Reset the model cache
        
        Args:
            model_name: Optional name of specific model to reset, or all if None
        """
        if model_name:
            if model_name in self._models:
                del self._models[model_name]
                if model_name in self._model_load_time:
                    del self._model_load_time[model_name]
                logger.info(f"Cache reset for model: {model_name}")
        else:
            self._models = {}
            self._model_load_time = {}
            logger.info("Cache reset for all models")
