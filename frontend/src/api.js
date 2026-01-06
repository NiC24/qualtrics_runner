import axios from 'axios';

const API_Base = 'http://localhost:8000';

export const uploadCSV = async (file) => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await axios.post(`${API_Base}/upload`, formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
    });
    return response.data;
};

export const startRun = async (sessionId, config) => {
    const response = await axios.post(`${API_Base}/run/${sessionId}`, config);
    return response.data;
};

export const getStatus = async (sessionId) => {
    const response = await axios.get(`${API_Base}/status/${sessionId}`);
    return response.data;
};

export const getLogs = async (sessionId) => {
    const response = await axios.get(`${API_Base}/logs/${sessionId}`);
    return response.data;
};

export const downloadReport = async (sessionId) => {
    const response = await axios.get(`${API_Base}/report/${sessionId}`, { responseType: 'blob' });
    return response.data;
};
