import React, { createContext, useContext, useReducer, useEffect, useRef } from 'react';
import { Product, CartItem, UserInventory, ShopListing } from '../lib/firebase';
import { useAuth } from './AuthContext';

interface SellingItem {
  product: Product;
  quantity: number;
}

interface CartState {
  items: CartItem[];
  sellingItems: SellingItem[];
  inventory: UserInventory[];
  shopListings: ShopListing[];
  total: number;
  itemCount: number;
}

interface CartContextType extends CartState {
  addToCart: (product: Product, quantity?: number) => void;
  addToSelling: (product: Product, quantity: number) => void;
  removeFromSelling: (productId: string) => void;
  removeFromCart: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  updateInventoryQuantity: (productId: string, quantity: number) => void;
  loadUserData: (inventory: UserInventory[], shopListings: ShopListing[]) => void;
  syncCartWithListings: (listings: ShopListing[]) => void;
  getInventoryQuantity: (productId: string) => number;
  getShopQuantity: (productId: string) => number;
  clearCart: () => void;
}

type CartAction =
  | { type: 'ADD_TO_CART'; payload: { product: Product; quantity: number } }
  | { type: 'ADD_TO_SELLING'; payload: { product: Product; quantity: number } }
  | { type: 'REMOVE_FROM_SELLING'; payload: string }
  | { type: 'REMOVE_FROM_CART'; payload: string }
  | { type: 'UPDATE_QUANTITY'; payload: { productId: string; quantity: number } }
  | { type: 'UPDATE_INVENTORY_QUANTITY'; payload: { productId: string; quantity: number } }
  | { type: 'LOAD_USER_DATA'; payload: { inventory: UserInventory[]; shopListings: ShopListing[] } }
  | { type: 'SYNC_LISTINGS'; payload: ShopListing[] }
  | { type: 'CLEAR_CART' }
  | { type: 'LOAD_CART'; payload: { items: CartItem[]; sellingItems: SellingItem[] } }
  | { type: 'CLEAR_USER_DATA' };

const CartContext = createContext<CartContextType | undefined>(undefined);

const computeTotals = (items: CartItem[]) => {
  const total = items.reduce((sum, item) => sum + ((Number(item.product.price) || 0) * item.quantity), 0);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  return { total, itemCount };
};

const clampToStock = (quantity: number, stock?: number) => {
  const safeQty = Math.max(1, quantity);
  if (typeof stock === 'number' && stock > 0) {
    return Math.min(safeQty, stock);
  }
  return safeQty;
};

const cartReducer = (state: CartState, action: CartAction): CartState => {
  switch (action.type) {
    case 'ADD_TO_CART': {
      const { product, quantity } = action.payload;
      const existingItem = state.items.find(item => item.product.id === product.id);
      
      let newItems: CartItem[];
      if (existingItem) {
        newItems = state.items.map(item =>
          item.product.id === product.id
            ? {
                ...item,
                product: { ...item.product, ...product },
                quantity: clampToStock(item.quantity + quantity, product.stock),
              }
            : item
        );
      } else {
        newItems = [...state.items, { product, quantity: clampToStock(quantity, product.stock) }];
      }
      
      return { ...state, items: newItems, ...computeTotals(newItems) };
    }
    
    case 'ADD_TO_SELLING': {
      const existingItem = state.sellingItems.find(item => item.product.id === action.payload.product.id);
      
      let newSellingItems: SellingItem[];
      if (existingItem) {
        newSellingItems = state.sellingItems.map(item =>
          item.product.id === action.payload.product.id
            ? { ...item, quantity: item.quantity + action.payload.quantity }
            : item
        );
      } else {
        const productForSale = { ...action.payload.product, forSale: true };
        newSellingItems = [...state.sellingItems, { product: productForSale, quantity: action.payload.quantity }];
      }
      
      return { ...state, sellingItems: newSellingItems };
    }
    
    case 'UPDATE_INVENTORY_QUANTITY': {
      const newInventory = state.inventory.map(item =>
        item.product_id === action.payload.productId
          ? { ...item, quantity: Math.max(0, action.payload.quantity) }
          : item
      );
      
      return { ...state, inventory: newInventory };
    }
    
    case 'LOAD_USER_DATA': {
      const sellingItems: SellingItem[] = action.payload.shopListings
        .filter(listing => !!listing.product)
        .map(listing => ({
          product: listing.product!,
          quantity: listing.quantity
        }));
      
      return { 
        ...state, 
        inventory: action.payload.inventory,
        shopListings: action.payload.shopListings,
        sellingItems
      };
    }

    case 'SYNC_LISTINGS': {
      if (state.items.length === 0 || action.payload.length === 0) return state;

      let changed = false;
      const newItems = state.items.map(item => {
        const match = action.payload.find(l =>
          (item.product.listing_id && l.id === item.product.listing_id) ||
          l.product_id === item.product.id
        );
        if (!match) return item;

        const updatedPrice = Number(match.price) || 0;
        const updatedStock = Number(match.quantity) || 0;
        const clampedQty = updatedStock > 0 ? Math.min(item.quantity, updatedStock) : item.quantity;

        if (
          item.product.price !== updatedPrice ||
          item.product.stock !== updatedStock ||
          item.product.listing_id !== match.id ||
          item.quantity !== clampedQty
        ) {
          changed = true;
          return {
            ...item,
            quantity: clampedQty,
            product: {
              ...item.product,
              price: updatedPrice,
              stock: updatedStock,
              listing_id: match.id,
              seller_id: match.user_id,
              seller_name: match.user_profiles?.username || item.product.seller_name,
            },
          };
        }
        return item;
      });

      if (!changed) return state;
      return { ...state, items: newItems, ...computeTotals(newItems) };
    }
    
    case 'REMOVE_FROM_SELLING': {
      const newSellingItems = state.sellingItems.filter(item => item.product.id !== action.payload);
      return { ...state, sellingItems: newSellingItems };
    }
    
    case 'REMOVE_FROM_CART': {
      const newItems = state.items.filter(item => item.product.id !== action.payload);
      return { ...state, items: newItems, ...computeTotals(newItems) };
    }
    
    case 'UPDATE_QUANTITY': {
      const newItems = state.items.map(item => {
        if (item.product.id !== action.payload.productId) return item;
        const requested = Math.max(0, action.payload.quantity);
        if (requested === 0) return { ...item, quantity: 0 };
        return { ...item, quantity: clampToStock(requested, item.product.stock) };
      }).filter(item => item.quantity > 0);
      
      return { ...state, items: newItems, ...computeTotals(newItems) };
    }
    
    case 'CLEAR_CART':
      return { ...state, items: [], total: 0, itemCount: 0 };
    
    case 'CLEAR_USER_DATA':
      return { ...state, inventory: [], shopListings: [], sellingItems: [] };
    
    case 'LOAD_CART': {
      const items = action.payload.items || [];
      return { 
        ...state,
        items, 
        sellingItems: action.payload.sellingItems || [],
        ...computeTotals(items)
      };
    }
    
    default:
      return state;
  }
};

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const prevUserIdRef = useRef<string | null>(null);
  const [state, dispatch] = useReducer(cartReducer, {
    items: [],
    sellingItems: [],
    inventory: [],
    shopListings: [],
    total: 0,
    itemCount: 0,
  });

  // Load user-scoped cart on sign in and clear in-memory cart on sign out
  useEffect(() => {
    const currentUserId = user?.id || null;
    const prevUserId = prevUserIdRef.current;

    if (!currentUserId) {
      if (prevUserId) {
        dispatch({ type: 'CLEAR_CART' });
        dispatch({ type: 'CLEAR_USER_DATA' });
      }
      prevUserIdRef.current = null;
      return;
    }

    if (currentUserId !== prevUserId) {
      const cartKey = `aztec-cart-${currentUserId}`;
      const sellingKey = `aztec-selling-${currentUserId}`;
      const savedCart = localStorage.getItem(cartKey) || localStorage.getItem('aztec-cart');
      const savedSelling = localStorage.getItem(sellingKey) || localStorage.getItem('aztec-selling');

      if (savedCart) {
        try {
          const cartItems = JSON.parse(savedCart);
          const sellingItems = savedSelling ? JSON.parse(savedSelling) : [];
          dispatch({ type: 'LOAD_CART', payload: { items: cartItems, sellingItems } });
        } catch (error) {
          console.error('Error loading cart from localStorage:', error);
          localStorage.removeItem(cartKey);
          localStorage.removeItem(sellingKey);
        }
      } else {
        dispatch({ type: 'CLEAR_CART' });
      }
      prevUserIdRef.current = currentUserId;
    }
  }, [user]);

  // Save cart to localStorage for the active user whenever it changes
  useEffect(() => {
    if (!user?.id) return;
    localStorage.setItem(`aztec-cart-${user.id}`, JSON.stringify(state.items));
    localStorage.setItem(`aztec-selling-${user.id}`, JSON.stringify(state.sellingItems));
  }, [state.items, state.sellingItems, user?.id]);

  const addToCart = (product: Product, quantity = 1) => {
    dispatch({ type: 'ADD_TO_CART', payload: { product, quantity } });
  };

  const addToSelling = (product: Product, quantity: number) => {
    dispatch({ type: 'ADD_TO_SELLING', payload: { product, quantity } });
  };

  const removeFromSelling = (productId: string) => {
    dispatch({ type: 'REMOVE_FROM_SELLING', payload: productId });
  };

  const removeFromCart = (productId: string) => {
    dispatch({ type: 'REMOVE_FROM_CART', payload: productId });
  };

  const updateQuantity = (productId: string, quantity: number) => {
    dispatch({ type: 'UPDATE_QUANTITY', payload: { productId, quantity } });
  };

  const clearCart = () => {
    dispatch({ type: 'CLEAR_CART' });
  };

  const updateInventoryQuantity = (productId: string, quantity: number) => {
    dispatch({ type: 'UPDATE_INVENTORY_QUANTITY', payload: { productId, quantity } });
  };

  const loadUserData = (inventory: UserInventory[], shopListings: ShopListing[]) => {
    dispatch({ type: 'LOAD_USER_DATA', payload: { inventory, shopListings } });
  };

  const syncCartWithListings = (listings: ShopListing[]) => {
    dispatch({ type: 'SYNC_LISTINGS', payload: listings });
  };

  const getInventoryQuantity = (productId: string): number => {
    const inventoryItem = state.inventory.find(item => item.product_id === productId);
    return inventoryItem ? inventoryItem.quantity : 0;
  };

  const getShopQuantity = (productId: string): number => {
    const shopItem = state.shopListings.find(item => item.product_id === productId);
    return shopItem ? shopItem.quantity : 0;
  };

  const value = {
    ...state,
    addToCart,
    addToSelling,
    removeFromSelling,
    removeFromCart,
    updateQuantity,
    updateInventoryQuantity,
    loadUserData,
    syncCartWithListings,
    getInventoryQuantity,
    getShopQuantity,
    clearCart,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
