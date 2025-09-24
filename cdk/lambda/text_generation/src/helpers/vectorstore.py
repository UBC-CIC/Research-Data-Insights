from typing import Dict
from helpers.helper import get_vectorstore

def get_vectorstore_retriever(llm, vectorstore_config_dict: Dict[str, str], embeddings):
    """Simple vectorstore retriever without complex history awareness."""
    
    vectorstore, _ = get_vectorstore(
        collection_name=vectorstore_config_dict['collection_name'],
        embeddings=embeddings,
        dbname=vectorstore_config_dict['dbname'],
        user=vectorstore_config_dict['user'],
        password=vectorstore_config_dict['password'],
        host=vectorstore_config_dict['host'],
        port=int(vectorstore_config_dict['port'])
    )
    
    return vectorstore.as_retriever()

def get_agenda_retriever(llm, agenda_id: str, document_type: str, vectorstore_config_dict: Dict[str, str], embeddings, selected_documents=None):
    """Get retriever for selected agenda documents only."""
    import psycopg2
    
    try:
        conn = psycopg2.connect(
            dbname=vectorstore_config_dict['dbname'],
            user=vectorstore_config_dict['user'],
            password=vectorstore_config_dict['password'],
            host=vectorstore_config_dict['host'],
            port=int(vectorstore_config_dict['port'])
        )
        cur = conn.cursor()
        
        doc_ids = []
        
        # Ensure selected_documents is always a list
        if selected_documents is None:
            selected_documents = []
        elif not isinstance(selected_documents, list):
            selected_documents = list(selected_documents) if selected_documents else []
        
        print(f"Document type: {document_type}, Selected documents: {selected_documents} (type: {type(selected_documents)})")
        
        # Get context documents
        if document_type in ["context", "both", ""]:
            # Only get context documents that are in the selected_documents list
            if len(selected_documents) > 0:
                placeholders = ','.join(['%s'] * len(selected_documents))
                query_params = [agenda_id] + list(selected_documents)  # Ensure it's a list
                cur.execute(f"""
                    SELECT id_context_doc FROM context_documents 
                    WHERE research_agenda_id = %s AND id_context_doc IN ({placeholders})
                """, query_params)
                context_docs = [str(row[0]) for row in cur.fetchall()]
                print(f"Selected context documents from DB: {context_docs}")
                doc_ids.extend(context_docs)
            else:
                # User explicitly selected no context documents - respect their choice
                print("No context documents selected by user - skipping context documents")
        
        # Get research observations
        if document_type in ["observations", "both", ""]:
            # Only get research observations that are in the selected_documents list
            if len(selected_documents) > 0:
                placeholders = ','.join(['%s'] * len(selected_documents))
                query_params = [agenda_id] + list(selected_documents)  # Ensure it's a list
                cur.execute(f"""
                    SELECT id_research_observations FROM research_observations 
                    WHERE research_agenda_id = %s AND id_research_observations IN ({placeholders})
                """, query_params)
                research_obs = [str(row[0]) for row in cur.fetchall()]
                print(f"Selected research observations from DB: {research_obs}")
                doc_ids.extend(research_obs)
            else:
                # User explicitly selected no research observations - respect their choice
                print("No research observations selected by user - skipping research observations")
        
        print(f"Final doc_ids to create retrievers for: {doc_ids}")
        
        # Check if collections actually exist in PostgreSQL and create retrievers
        retrievers = []
        for doc_id in doc_ids:
            try:
                # Check if collection exists
                cur.execute("SELECT COUNT(*) FROM langchain_pg_collection WHERE name = %s", (doc_id,))
                count = cur.fetchone()[0]
                print(f"Collection {doc_id} exists: {count > 0}")
                
                if count > 0:
                    # Check if it has embeddings
                    cur.execute("""
                        SELECT COUNT(*) FROM langchain_pg_embedding 
                        WHERE collection_id = (SELECT uuid FROM langchain_pg_collection WHERE name = %s)
                    """, (doc_id,))
                    embedding_count = cur.fetchone()[0]
                    print(f"Collection {doc_id} has {embedding_count} embeddings")
                    
                    if embedding_count > 0:
                        # Create retriever for this document
                        config = vectorstore_config_dict.copy()
                        config['collection_name'] = doc_id
                        retriever = get_vectorstore_retriever(llm, config, embeddings)
                        retrievers.append(retriever)
                        print(f"Added retriever for collection: {doc_id}")
                    else:
                        print(f"Skipping collection {doc_id} - no embeddings found")
                else:
                    print(f"Skipping collection {doc_id} - does not exist")
                    
            except Exception as e:
                print(f"Failed to create retriever for {doc_id}: {e}")
        
        cur.close()
        conn.close()
        
        if not retrievers:
            print("No valid retrievers created - no documents with embeddings found")
            return None
        
        print(f"Created {len(retrievers)} valid retrievers")
        
        # If only one retriever, return it directly
        if len(retrievers) == 1:
            return retrievers[0]
        
        # Merge multiple retrievers
        from langchain.retrievers import MergerRetriever
        merged_retriever = MergerRetriever(retrievers=retrievers)
        print(f"Created merged retriever with {len(retrievers)} collections")
        return merged_retriever
        
    except Exception as e:
        print(f"Error in get_agenda_retriever: {e}")
        import traceback
        traceback.print_exc()
        return None
