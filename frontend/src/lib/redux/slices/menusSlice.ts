import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface MenusState {
  allowed: string[];
  isSuperuser: boolean;
  loaded: boolean;
}

const initialState: MenusState = {
  allowed: [],
  isSuperuser: false,
  loaded: false,
};

const menusSlice = createSlice({
  name: 'menus',
  initialState,
  reducers: {
    setMenus: (
      state,
      action: PayloadAction<{ menus: string[]; is_superuser: boolean }>,
    ) => {
      state.allowed = action.payload.menus;
      state.isSuperuser = action.payload.is_superuser;
      state.loaded = true;
    },
    clearMenus: (state) => {
      state.allowed = [];
      state.isSuperuser = false;
      state.loaded = false;
    },
  },
});

export const { setMenus, clearMenus } = menusSlice.actions;
export default menusSlice.reducer;
