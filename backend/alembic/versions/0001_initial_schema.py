"""Initial DiscoverScholars v1.0 schema with pgvector, graph tables, and full-text search

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-17
"""

from alembic import op
from pgvector.sqlalchemy import Vector
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("hashed_password", sa.String(255), nullable=True),
        sa.Column("user_type", sa.String(32), nullable=False, server_default="general"),
        sa.Column("title", sa.String(160), nullable=True),
        sa.Column("institution", sa.String(255), nullable=True),
        sa.Column("openalex_author_id", sa.String(64), nullable=True),
        sa.Column("orcid_id", sa.String(64), nullable=True),
        sa.Column(
            "stations", postgresql.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "focus_tags", postgresql.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column("researcher_stats", postgresql.JSONB, nullable=True),
        sa.Column(
            "has_completed_onboarding", sa.Boolean, nullable=False, server_default=sa.text("false")
        ),
        sa.Column(
            "has_selected_topics", sa.Boolean, nullable=False, server_default=sa.text("false")
        ),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        sa.Column("last_login", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_openalex_author_id", "users", ["openalex_author_id"], unique=True)
    op.create_index("ix_users_orcid_id", "users", ["orcid_id"], unique=True)

    op.create_table(
        "refresh_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"], unique=True)

    op.create_table(
        "papers",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("title", sa.Text, nullable=False),
        sa.Column("abstract", sa.Text, nullable=False, server_default=""),
        sa.Column("year", sa.Integer, nullable=False),
        sa.Column("publication_date", sa.Date, nullable=True),
        sa.Column("citations_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("primary_domain", sa.String(80), nullable=False),
        sa.Column(
            "topics", postgresql.JSONB, nullable=False, server_default=sa.text("'[]'::jsonb")
        ),
        sa.Column(
            "authors_display",
            postgresql.JSONB,
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("venue", sa.String(255), nullable=True),
        sa.Column("doi", sa.String(255), nullable=True),
        sa.Column("landing_url", sa.Text, nullable=True),
        sa.Column("pdf_url", sa.Text, nullable=True),
        sa.Column("embedding", Vector(384), nullable=True),
        sa.Column("search_tsv", postgresql.TSVECTOR, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_papers_year", "papers", ["year"])
    op.create_index("ix_papers_citations_count", "papers", ["citations_count"])
    op.create_index("ix_papers_primary_domain", "papers", ["primary_domain"])
    op.create_index("ix_papers_doi", "papers", ["doi"])
    op.create_index("ix_papers_search_tsv", "papers", ["search_tsv"], postgresql_using="gin")
    op.create_index("ix_papers_topics_gin", "papers", ["topics"], postgresql_using="gin")

    # HNSW cosine index for fast pgvector similarity search
    op.execute(
        """
        CREATE INDEX ix_papers_embedding_hnsw
        ON papers USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64)
        """
    )

    # Trigger to keep search_tsv updated automatically from title, abstract, and domain
    op.execute(
        """
        CREATE OR REPLACE FUNCTION papers_search_tsv_trigger() RETURNS trigger AS $$
        BEGIN
            NEW.search_tsv :=
                setweight(to_tsvector('english', coalesce(NEW.title, '')), 'A') ||
                setweight(to_tsvector('english', coalesce(NEW.primary_domain, '')), 'B') ||
                setweight(to_tsvector('english', coalesce(NEW.abstract, '')), 'C');
            RETURN NEW;
        END
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER tsvectorupdate_papers
        BEFORE INSERT OR UPDATE OF title, abstract, primary_domain ON papers
        FOR EACH ROW EXECUTE FUNCTION papers_search_tsv_trigger();
        """
    )

    op.create_table(
        "authors",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("institution", sa.String(255), nullable=True),
        sa.Column("works_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("citations_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("h_index", sa.Integer, nullable=False, server_default="0"),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_authors_name", "authors", ["name"])

    op.create_table(
        "paper_authors",
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "author_id",
            sa.String(64),
            sa.ForeignKey("authors.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("author_position", sa.Integer, nullable=False, server_default="0"),
    )
    op.create_index("ix_paper_authors_author_id", "paper_authors", ["author_id"])

    op.create_table(
        "citation_edges",
        sa.Column(
            "source_paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "target_paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            primary_key=True,
        ),
    )
    op.create_index("ix_citation_edges_source", "citation_edges", ["source_paper_id"])
    op.create_index("ix_citation_edges_target", "citation_edges", ["target_paper_id"])

    op.create_table(
        "coauthorship_edges",
        sa.Column(
            "author_a_id",
            sa.String(64),
            sa.ForeignKey("authors.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "author_b_id",
            sa.String(64),
            sa.ForeignKey("authors.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("weight", sa.Integer, nullable=False, server_default="1"),
    )
    op.create_index("ix_coauthorship_edges_a", "coauthorship_edges", ["author_a_id"])
    op.create_index("ix_coauthorship_edges_b", "coauthorship_edges", ["author_b_id"])

    op.create_table(
        "paper_graph_layout",
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("x", sa.Float, nullable=False, server_default="0"),
        sa.Column("y", sa.Float, nullable=False, server_default="0"),
        sa.Column("community_id", sa.Integer, nullable=False, server_default="0"),
        sa.Column("in_degree", sa.Integer, nullable=False, server_default="0"),
        sa.Column("out_degree", sa.Integer, nullable=False, server_default="0"),
        sa.Column("pagerank", sa.Float, nullable=False, server_default="0"),
        sa.Column(
            "in_giant_component", sa.Boolean, nullable=False, server_default=sa.text("false")
        ),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_paper_graph_layout_community", "paper_graph_layout", ["community_id"])
    op.create_index("ix_paper_graph_layout_giant", "paper_graph_layout", ["in_giant_component"])

    op.create_table(
        "graph_summaries",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("node_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("edge_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("modularity", sa.Float, nullable=False, server_default="0"),
        sa.Column("avg_degree", sa.Float, nullable=False, server_default="0"),
        sa.Column("avg_clustering", sa.Float, nullable=False, server_default="0"),
        sa.Column("homophily", sa.Float, nullable=False, server_default="0"),
        sa.Column("giant_component_size", sa.Integer, nullable=False, server_default="0"),
        sa.Column(
            "community_distribution",
            postgresql.JSONB,
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column(
            "computed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "paper_genomes",
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("categories", postgresql.JSONB, nullable=False),
        sa.Column("summary", sa.Text, nullable=False),
        sa.Column("source", sa.String(32), nullable=False, server_default="local_nlp"),
        sa.Column("model_name", sa.String(120), nullable=False, server_default="all-MiniLM-L6-v2"),
        sa.Column(
            "generated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )

    op.create_table(
        "bookmarks",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("notes", sa.Text, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.UniqueConstraint("user_id", "paper_id", name="uq_bookmarks_user_paper"),
    )
    op.create_index("ix_bookmarks_user_id", "bookmarks", ["user_id"])
    op.create_index("ix_bookmarks_paper_id", "bookmarks", ["paper_id"])

    op.create_table(
        "user_events",
        sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("event_type", sa.String(32), nullable=False),
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "metadata_json", postgresql.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_user_events_user_id", "user_events", ["user_id"])
    op.create_index("ix_user_events_event_type", "user_events", ["event_type"])
    op.create_index("ix_user_events_created_at", "user_events", ["created_at"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("type", sa.String(32), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.Text, nullable=False),
        sa.Column(
            "paper_id",
            sa.String(64),
            sa.ForeignKey("papers.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "metrics", postgresql.JSONB, nullable=False, server_default=sa.text("'{}'::jsonb")
        ),
        sa.Column("is_read", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
    )
    op.create_index("ix_notifications_user_id", "notifications", ["user_id"])
    op.create_index("ix_notifications_type", "notifications", ["type"])
    op.create_index("ix_notifications_is_read", "notifications", ["is_read"])
    op.create_index("ix_notifications_created_at", "notifications", ["created_at"])

    op.create_table(
        "sync_jobs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("query", sa.String(255), nullable=False),
        sa.Column("domain", sa.String(80), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
        sa.Column("fetched_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("inserted_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("updated_count", sa.Integer, nullable=False, server_default="0"),
        sa.Column("edges_added", sa.Integer, nullable=False, server_default="0"),
        sa.Column("error_message", sa.Text, nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS tsvectorupdate_papers ON papers")
    op.execute("DROP FUNCTION IF EXISTS papers_search_tsv_trigger")
    for table in [
        "sync_jobs",
        "notifications",
        "user_events",
        "bookmarks",
        "paper_genomes",
        "graph_summaries",
        "paper_graph_layout",
        "coauthorship_edges",
        "citation_edges",
        "paper_authors",
        "authors",
        "papers",
        "refresh_tokens",
        "users",
    ]:
        op.drop_table(table)
