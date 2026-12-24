import React, { useEffect } from "react";
import ReactDOM from "react-dom";
import Navbar from "./components/Navbar/Navbar";
import Footer from "./components/Footer/Footer";
import { Route, Routes, useLocation } from "react-router-dom";
import Home from "./pages/Home/Home";
import Cart from "./pages/Cart/Cart";
import CartItemDetails from "./pages/CartItemDetails/CartItemDetails";
import PlaceOrder from "./pages/PlaceOrder/PlaceOrder";
import TrackOrder from "./pages/TrackOrder/TrackOrder";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { trackPage } from "./utils/analytics";

// Every address that is not the home page
const OTHER_PAGES = /^\/(cart|order|orders|track|track-order|trackorder|myorders|my-orders)(\/|$)/;

const App = () => {
  const { pathname } = useLocation();
  const isHome = !OTHER_PAGES.test(pathname);

  // Count the visit (Google Analytics, live site only)
  useEffect(() => {
    trackPage(pathname);
  }, [pathname]);

  const toastRoot = typeof document !== "undefined" ? document.getElementById("toast-root") || document.body : null;

  return (
    <>
      {toastRoot &&
        ReactDOM.createPortal(
          <ToastContainer
            position="top-right"
            autoClose={3000}
            hideProgressBar={false}
            newestOnTop
            closeOnClick
            rtl={false}
            pauseOnFocusLoss
            draggable
            pauseOnHover
            theme="light"
            style={{ zIndex: 99999999 }}
          />,
          toastRoot
        )}
      <Navbar />
      <div className="app">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/cart/item/:cartItemId" element={<CartItemDetails />} />
          <Route path="/cart/details/:cartItemId" element={<CartItemDetails />} />
          <Route path="/order" element={<PlaceOrder />} />
          <Route path="/track" element={<TrackOrder />} />
          <Route path="/track-order" element={<TrackOrder />} />
          <Route path="/trackorder" element={<TrackOrder />} />
          <Route path="/myorders" element={<TrackOrder />} />
          <Route path="/my-orders" element={<TrackOrder />} />
          <Route path="/orders" element={<TrackOrder />} />
          <Route path="*" element={<Home />} />
        </Routes>
      </div>
      {/* The footer is on the home page only */}
      {isHome && <Footer />}
    </>
  );
};

export default App;
