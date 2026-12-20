import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { GET_ENVIRONMENT } from "@/backend/delivery";
type envirnomentProps = {
  id: string;
  name: string;
  owner: { name: string };
  collaborators: any
};

export default function Search() {
  const [name, setName] = useState('');

  const [envirnoments, setEnvironments] = useState<envirnomentProps[] | null>(null);


  async function getEnvirnoment() {
    if (!name || name === '' || name === ' ') {
      setEnvironments([])
      return;
    }

    const data = await GET_ENVIRONMENT({ name: name.trim() });

    // Type guard to validate the data structure
    if (typeof data === 'string') {
      console.error(data); // Handle error message if `data` is a string
      setEnvironments(null);
      return;
    }

    if (Array.isArray(data)) {
      setEnvironments(data as envirnomentProps[]); // Explicitly cast to expected type
    } else {
      console.error("Unexpected data format received");
      setEnvironments(null);
    }
  }

  useEffect(() => {
    getEnvirnoment();
  }, [name]);

  return (
    <div className="mt-1 relative ">
      <Input
        type="text"
        placeholder="Search for environment"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="bg-slate-50 w-20 md:w-auto border rounded-2xl h-11 font-medium border-blue-200 shadow-md md:p-3"
      />
      {name !== "" || !name || envirnoments ? (
        <div className="absolute top-16 left-3 bg-slate-200 shadow-sm shadow-blue-200">
          <ul className="space-y-2">

            {envirnoments && envirnoments!.map((item) => (
              <button onClick={() => {
                localStorage.setItem("envId", item.id);
                setName('')
                return
              }} key={item.id} className="p-2 border rounded-md cursor-pointer">
                <p>
                  <span className="font-bold text-sm text-start text-blue-700">Name:</span> {item.name}
                </p>
                <p>
                  <span className="font-bold text-sm text-start text-blue-700">Owner:</span> {item.owner.name}
                </p>
              </button>
            ))}
          </ul>
        </div>
      ) : (
        <p>No environment found</p>
      )}
    </div>
  );
}