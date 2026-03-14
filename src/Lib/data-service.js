// Data Service - Replace this with your own backend API calls
// This service provides a simple interface for managing church data

const getAuthToken = () => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("authToken");
  };
  
  const apiCall = async (endpoint, options = {}) => {
    const token = getAuthToken();
    const headers = {
      "Content-Type": "application/json",
      ...(token && { Authorization: `Bearer ${token}` }),
    };
  
    const response = await fetch(`/api${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers },
    });
  
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.message || "API call failed");
    }
  
    return response.json();
  };
  
  // Service Records
  export const serviceRecords = {
    async getAll() {
      const stored = localStorage.getItem("serviceRecords");
      return stored ? JSON.parse(stored) : [];
    },
  
    async add(record) {
      const records = await this.getAll();
      const newRecord = { ...record, id: Date.now().toString() };
      records.push(newRecord);
      localStorage.setItem("serviceRecords", JSON.stringify(records));
      return newRecord;
    },
  
    async update(id, record) {
      const records = await this.getAll();
      const index = records.findIndex((r) => r.id === id);
      if (index >= 0) {
        records[index] = { ...records[index], ...record };
        localStorage.setItem("serviceRecords", JSON.stringify(records));
        return records[index];
      }
      throw new Error("Record not found");
    },
  
    async delete(id) {
      const records = await this.getAll();
      const filtered = records.filter((r) => r.id !== id);
      localStorage.setItem("serviceRecords", JSON.stringify(filtered));
    },
  };
  
  // Members
  export const members = {
    async getAll() {
      const stored = localStorage.getItem("members");
      return stored ? JSON.parse(stored) : [];
    },
  
    async add(member) {
      const list = await this.getAll();
      const newMember = { ...member, id: Date.now().toString() };
      list.push(newMember);
      localStorage.setItem("members", JSON.stringify(list));
      return newMember;
    },
  
    async delete(id) {
      const list = await this.getAll();
      const filtered = list.filter((m) => m.id !== id);
      localStorage.setItem("members", JSON.stringify(filtered));
    },
  };
  
  // Attendance
  export const attendance = {
    async getByDate(date) {
      const stored = localStorage.getItem(`attendance_${date}`);
      return stored ? JSON.parse(stored) : {};
    },
  
    async markPresent(date, memberId, isPresent) {
      const data = await this.getByDate(date);
      data[memberId] = isPresent;
      localStorage.setItem(`attendance_${date}`, JSON.stringify(data));
      return data;
    },
  };
  
  // Real-time listeners - for your backend, implement actual WebSocket or polling
  export const listeners = {
    onRecordsChange: (callback) => {
      // Return unsubscribe function
      return () => {};
    },
  
    onMembersChange: (callback) => {
      // Return unsubscribe function
      return () => {};
    },
  };