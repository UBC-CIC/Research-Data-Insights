import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  CircularProgress,
  IconButton,
} from '@mui/material';
import { Close, Download, OpenInNew } from '@mui/icons-material';
import { fetchAuthSession } from 'aws-amplify/auth';

export default function DocumentViewer({ 
  open, 
  onClose, 
  documentId, 
  documentType, 
  agendaId 
}) {
  const [loading, setLoading] = useState(false);
  const [documentData, setDocumentData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (open && documentId) {
      fetchDocumentUrl();
    }
  }, [open, documentId]);

  const fetchDocumentUrl = async () => {
    setLoading(true);
    setError(null);
    
    try {
      const session = await fetchAuthSession();
      const token = session.tokens.idToken;
      
      const endpoint = documentType === 'context' 
        ? `agenda/${agendaId}/context-document/${documentId}/view`
        : `agenda/${agendaId}/research-observation/${documentId}/view`;

      const response = await fetch(
        `${import.meta.env.VITE_API_ENDPOINT}${endpoint}`,
        {
          headers: {
            Authorization: token,
          },
        }
      );

      if (response.ok) {
        const data = await response.json();
        setDocumentData(data);
      } else {
        setError('Failed to load document');
      }
    } catch (err) {
      setError('Error loading document');
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = () => {
    if (documentData?.presigned_url) {
      const link = document.createElement('a');
      link.href = documentData.presigned_url;
      link.download = documentData.document_name;
      link.click();
    }
  };

  const handleOpenInNewTab = () => {
    if (documentData?.presigned_url) {
      window.open(documentData.presigned_url, '_blank');
    }
  };

  const renderDocumentContent = () => {
    if (loading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
          <CircularProgress />
        </Box>
      );
    }

    if (error) {
      return (
        <Box sx={{ textAlign: 'center', p: 4 }}>
          <Typography color="error">{error}</Typography>
        </Box>
      );
    }

    if (!documentData) return null;

    const { file_type } = documentData;

    if (file_type === 'pdf') {
      return (
        <iframe
          src={documentData.presigned_url}
          width="100%"
          height="600px"
          style={{ border: 'none' }}
          title={documentData.document_name}
        />
      );
    } else if (['jpg', 'jpeg', 'png', 'gif'].includes(file_type)) {
      return (
        <img
          src={documentData.presigned_url}
          alt={documentData.document_name}
          style={{ maxWidth: '100%', height: 'auto' }}
        />
      );
    } else if (file_type === 'mp3') {
      return (
        <audio controls style={{ width: '100%' }}>
          <source src={documentData.presigned_url} type="audio/mpeg" />
          Your browser does not support the audio element.
        </audio>
      );
    } else {
      return (
        <Box sx={{ textAlign: 'center', p: 4 }}>
          <Typography variant="h6" gutterBottom>
            {documentData.document_name}
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            This file type cannot be previewed directly.
          </Typography>
          <Button
            variant="contained"
            startIcon={<Download />}
            onClick={handleDownload}
          >
            Download File
          </Button>
        </Box>
      );
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="lg"
      fullWidth
      PaperProps={{
        sx: { height: '80vh' }
      }}
    >
      <DialogTitle>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6">
            {documentData?.document_name || 'Document Viewer'}
          </Typography>
          <Box>
            {documentData && (
              <>
                <IconButton onClick={handleOpenInNewTab} size="small">
                  <OpenInNew />
                </IconButton>
                <IconButton onClick={handleDownload} size="small">
                  <Download />
                </IconButton>
              </>
            )}
            <IconButton onClick={onClose} size="small">
              <Close />
            </IconButton>
          </Box>
        </Box>
      </DialogTitle>
      
      <DialogContent sx={{ p: 0 }}>
        {renderDocumentContent()}
      </DialogContent>
      
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}