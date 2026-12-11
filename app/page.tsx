'use client'
import { DataPhones } from "./components/DataProvider";
import ComputerGuyClientsBoard from "./components/ComputerGuyClientsBoard";
import Delivery from "./components/delivery/delivery";

export default function Home() {
  const { isAllowed } = DataPhones()

  return (
    <div className="lg:w-[1200px] container mx-auto mt-8">
      {isAllowed === true ? <ComputerGuyClientsBoard /> : <Delivery />}
    </div>
  );
}
