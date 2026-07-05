import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface FeaturesState {
  enable_announcements: boolean;
  enable_documents: boolean;
  enable_payroll: boolean;
  enable_leaves: boolean;
  enable_attendance: boolean;
  isLoaded: boolean;
}

const initialState: FeaturesState = {
  enable_announcements: true,
  enable_documents: true,
  enable_payroll: true,
  enable_leaves: true,
  enable_attendance: true,
  isLoaded: false,
};

const featuresSlice = createSlice({
  name: 'features',
  initialState,
  reducers: {
    setFeatures: (state, action: PayloadAction<Partial<FeaturesState>>) => {
      return { ...state, ...action.payload, isLoaded: true };
    },
    setFeaturesLoaded: (state, action: PayloadAction<boolean>) => {
      state.isLoaded = action.payload;
    },
  },
});

export const { setFeatures, setFeaturesLoaded } = featuresSlice.actions;
export default featuresSlice.reducer;
