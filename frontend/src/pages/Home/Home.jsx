import React from "react";
import FoodDisplay from "../../components/FoodDisplay/FoodDisplay";
import InstallApp from "../../components/InstallApp/InstallApp";

const Home = () => {
  return (
    <div className="home-page fade-in">
      <InstallApp variant="bar" />
      <FoodDisplay />
    </div>
  );
};

export default Home;
