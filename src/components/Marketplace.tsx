import React, { useState, useEffect } from 'react';
import { Plus, Minus, ShoppingCart, Package, Star, Filter, Search, AlertCircle, CheckCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useCart } from '../contexts/CartContext';
import { getAllShopListings, Product, ShopListing } from '../lib/firebase';
import CheckoutModal from './CheckoutModal';
import LoginPromptModal from './LoginPromptModal';

interface MarketplaceProps {
  onNavigate?: (page: string) => void;
}

const Marketplace: React.FC<MarketplaceProps> = ({ onNavigate }) => {
  const { user } = useAuth();
  const { addToCart, syncCartWithListings } = useCart();

  const [loading, setLoading] = useState(true);
  const [allShopListings, setAllShopListings] = useState<ShopListing[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [directBuyState, setDirectBuyState] = useState<{ product: Product; quantity: number } | null>(null);
  const [loginPromptAction, setLoginPromptAction] = useState<string | null>(null);

  useEffect(() => {
    loadAllData();
  }, [user]);

  const loadAllData = async () => {
    setLoading(true);
    try {
      const allListings = await getAllShopListings();
      setAllShopListings(allListings);
      if (user) {
        syncCartWithListings(allListings);
      }
    } catch (error) {
      console.error('Error loading marketplace data:', error);
      showMessage('error', 'Failed to load marketplace items. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3000);
  };

  const getSelectedQuantity = (listing: ShopListing) => {
    const qty = quantities[listing.id] ?? 1;
    return Math.min(Math.max(1, qty), Math.max(1, listing.quantity));
  };

  const updateListingQuantity = (listing: ShopListing, nextQty: number) => {
    const clamped = Math.min(Math.max(1, nextQty), Math.max(1, listing.quantity));
    setQuantities(prev => ({ ...prev, [listing.id]: clamped }));
  };

  const buildListingProduct = (listing: ShopListing): Product => ({
    ...listing.product!,
    price: Number(listing.price) || 0,
    stock: Number(listing.quantity) || 0,
    listing_id: listing.id,
    seller_id: listing.user_id,
    seller_name: listing.user_profiles?.username || 'Aztec Farmer',
  });

  const handleAddToCart = (listing: ShopListing) => {
    if (!user) {
      setLoginPromptAction('add items to your cart');
      return;
    }
    if (!listing.product) return;

    const selectedQty = getSelectedQuantity(listing);
    const product = buildListingProduct(listing);
    addToCart(product, selectedQty);
    showMessage('success', `${selectedQty}x ${product.name} added to cart (₹${(product.price * selectedQty).toFixed(2)})!`);
  };

  const handleBuyNow = (listing: ShopListing) => {
    if (!user) {
      setLoginPromptAction('purchase this item');
      return;
    }
    if (!listing.product) return;

    const selectedQty = getSelectedQuantity(listing);
    setDirectBuyState({
      product: buildListingProduct(listing),
      quantity: selectedQty,
    });
  };

  const filteredProducts = allShopListings.filter(listing => {
    if (!listing.product) return false;
    const matchesFilter = filter === 'all' || listing.product.category === filter;
    const matchesSearch = listing.product.name.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-center py-20">
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
              <h2 className="text-xl font-semibold text-gray-900 mb-2">Loading Marketplace</h2>
              <p className="text-gray-600">Please wait while we load fresh produce...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8 flex flex-col md:flex-row md:items-start justify-between">
          <div>
            <h1 className="text-4xl font-bold text-gray-900 mb-2">Marketplace</h1>
            <p className="text-gray-600">Browse fresh produce from local farmers</p>
          </div>
          {onNavigate && (
            <button
              onClick={() => onNavigate('cart')}
              className="mt-4 md:mt-0 bg-emerald-600 text-white px-6 py-2 rounded-lg hover:bg-emerald-700 transition-colors font-medium flex items-center space-x-2 shadow-md"
            >
              <ShoppingCart className="h-5 w-5" />
              <span>Go to Cart</span>
            </button>
          )}
        </div>

        {/* Message Display */}
        {message && (
          <div className={`mb-6 p-3 rounded-lg flex items-center space-x-2 ${
            message.type === 'success' 
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}>
            {message.type === 'success' ? (
              <CheckCircle className="h-5 w-5" />
            ) : (
              <AlertCircle className="h-5 w-5" />
            )}
            <span className="text-sm font-medium">{message.text}</span>
          </div>
        )}

        {/* Filters */}
        <div className="mb-8 bg-white backdrop-blur-sm rounded-2xl shadow-2xl p-6 border border-gray-200">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
            <div className="flex flex-col sm:flex-row space-y-4 sm:space-y-0 sm:space-x-4">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-600 h-5 w-5" />
                <input
                  type="text"
                  placeholder="Search products..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent"
                />
              </div>
              <div className="relative">
                <Filter className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-600 h-5 w-5" />
                <select
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="pl-10 pr-8 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-emerald-500 focus:border-transparent appearance-none"
                >
                  <option value="all">All Categories</option>
                  <option value="leafy-greens">Leafy Greens</option>
                  <option value="herbs">Herbs</option>
                  <option value="fruits">Fruits & Vegetables</option>
                </select>
              </div>
            </div>
            <div className="text-sm text-gray-600">
              Showing {filteredProducts.length} products
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white backdrop-blur-sm rounded-2xl shadow-2xl p-12 text-center border border-gray-200">
            <ShoppingCart className="h-20 w-20 text-gray-600 mx-auto mb-6" />
            <h2 className="text-2xl font-bold text-gray-900 mb-4">No Products Available</h2>
            <p className="text-gray-600 mb-8">Check back later for fresh produce from other farmers!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProducts.map((listing) => {
              const selectedQty = getSelectedQuantity(listing);
              const unitPrice = Number(listing.price) || 0;
              const lineTotal = unitPrice * selectedQty;

              return (
                <div key={listing.id} className="bg-white backdrop-blur-sm rounded-2xl shadow-2xl overflow-hidden hover:shadow-emerald-500/20 transition-all duration-300 transform hover:-translate-y-2 border border-gray-200">
                  <div className="relative">
                    <img 
                      src={listing.product!.image_url} 
                      alt={listing.product!.name}
                      className="w-full h-48 object-cover"
                    />
                    <div className="absolute top-4 right-4 bg-emerald-600 text-white px-3 py-1 rounded-full text-sm font-medium">
                      {listing.product!.quality}
                    </div>
                    <div className="absolute top-4 left-4 bg-emerald-600 text-white px-3 py-1 rounded-full text-sm font-bold">
                      {listing.quantity} available
                    </div>
                  </div>
                  
                  <div className="p-6">
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="text-xl font-semibold text-gray-900">{listing.product!.name}</h3>
                      <div className="flex items-center space-x-1">
                        <Star className="h-4 w-4 text-yellow-400 fill-current" />
                        <span className="text-sm text-gray-600">{listing.product!.rating}</span>
                      </div>
                    </div>
                    
                    <p className="text-gray-600 text-sm mb-4 leading-relaxed">{listing.product!.description}</p>
                    
                    <div className="space-y-2 mb-4">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Unit Price:</span>
                        <span className="font-semibold text-emerald-600">₹{unitPrice.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Quantity:</span>
                        <div className="flex items-center space-x-2">
                          <button
                            type="button"
                            onClick={() => updateListingQuantity(listing, selectedQty - 1)}
                            disabled={selectedQty <= 1}
                            className="w-7 h-7 bg-gray-100 hover:bg-gray-200 disabled:opacity-40 rounded-full flex items-center justify-center transition-colors"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5 text-gray-800" />
                          </button>
                          <span className="text-gray-900 font-semibold w-8 text-center">{selectedQty}</span>
                          <button
                            type="button"
                            onClick={() => updateListingQuantity(listing, selectedQty + 1)}
                            disabled={selectedQty >= listing.quantity}
                            className="w-7 h-7 bg-emerald-100 hover:bg-emerald-200 disabled:opacity-40 rounded-full flex items-center justify-center transition-colors"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5 text-emerald-700" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-sm pt-1 border-t border-gray-100">
                        <span className="text-gray-700 font-medium">Total Price:</span>
                        <span className="font-bold text-emerald-600 text-lg">₹{lineTotal.toFixed(2)}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Seller:</span>
                        <span className="font-medium text-gray-900">{listing.user_profiles?.username || 'Aztec Farmer'}</span>
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Harvest Date:</span>
                        <span className="font-medium text-gray-900">{new Date(listing.product!.harvest_date).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="flex space-x-2">
                      <button 
                        onClick={() => handleAddToCart(listing)}
                        className="flex-1 bg-emerald-100 text-emerald-700 py-3 px-2 rounded-lg hover:bg-emerald-200 transition-colors font-medium flex items-center justify-center space-x-1"
                      >
                        <ShoppingCart className="h-4 w-4" />
                        <span>Add</span>
                      </button>
                      <button 
                        onClick={() => handleBuyNow(listing)}
                        className="flex-1 bg-emerald-600 text-white py-3 px-2 rounded-lg hover:bg-emerald-700 transition-colors font-medium flex items-center justify-center space-x-1"
                      >
                        <Package className="h-4 w-4" />
                        <span>Buy Now</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Checkout Modal */}
        <CheckoutModal
          isOpen={!!directBuyState}
          onClose={() => setDirectBuyState(null)}
          product={directBuyState?.product || null}
          initialQuantity={directBuyState?.quantity || 1}
          onOrderSuccess={loadAllData}
        />

        {/* Login Prompt Modal */}
        <LoginPromptModal
          isOpen={!!loginPromptAction}
          onClose={() => setLoginPromptAction(null)}
          onLogin={() => {
            setLoginPromptAction(null);
            onNavigate?.('login');
          }}
          actionDescription={loginPromptAction || undefined}
        />
      </div>
    </div>
  );
};

export default Marketplace;
