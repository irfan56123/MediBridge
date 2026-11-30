import { createContext, useContext, useState, useEffect } from 'react';
import { authApi } from '@/api/services';

const AuthContext = createContext(null);

const readStoredUser = () => {
  try {
    const stored = localStorage.getItem('hms_user');
    return stored ? JSON.parse(stored) : null;
  } catch {
    localStorage.removeItem('hms_user');
    return null;
  }
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    return readStoredUser();
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('hms_token');
    if (!token) {
      setLoading(false);
      return;
    }
    // Verify token is still valid and refresh user data
    authApi
      .getMe()
      .then((res) => {
        setUser(res.data.data);
        localStorage.setItem('hms_user', JSON.stringify(res.data.data));
      })
      .catch(() => {
        localStorage.removeItem('hms_token');
        localStorage.removeItem('hms_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const res = await authApi.login({ email, password });
    const data = res.data.data;
    localStorage.setItem('hms_token', data.token);
    localStorage.setItem('hms_user', JSON.stringify(data));
    setUser(data);
    return data;
  };

  const register = async (payload) => {
    const res = await authApi.register(payload);
    const data = res.data.data;
    const requestedRole = payload.role || 'patient';

    if (data.role !== requestedRole) {
      const error = new Error('The server created an account with a different role. The deployed backend may be outdated; redeploy it and try again.');
      error.response = { data: { message: error.message } };
      throw error;
    }

    if (data.token) {
      localStorage.setItem('hms_token', data.token);
      localStorage.setItem('hms_user', JSON.stringify(data));
      setUser(data);
    }
    return { ...data, message: res.data.message };
  };

  const logout = () => {
    localStorage.removeItem('hms_token');
    localStorage.removeItem('hms_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
