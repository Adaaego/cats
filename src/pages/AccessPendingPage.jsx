import { useNavigate } from "react-router-dom";
import { AlertCircle } from "lucide-react";
import { Button } from "../components/ui/Button";

const AccessPendingPage = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen flex items-center justify-center bg-linear-to-b from-muted/50 to-background px-4">
      <div className="w-full max-w-md bg-card rounded-xl shadow-xl p-8 border border-border text-center">
        <div className="inline-flex items-center justify-center w-14 h-14 bg-primary/10 rounded-full mb-4">
          <AlertCircle size={26} className="text-primary" strokeWidth={1.8} />
        </div>

        <h1 className="text-2xl font-bold text-foreground mb-3">
          Access not granted
        </h1>

        <p className="text-muted-foreground mb-6">
          Your account has been created, but you have not been granted access by
          the admin yet.
        </p>

        <Button onClick={() => navigate("/", { replace: true })} className="w-full">
          Back to Sign In
        </Button>
      </div>
    </div>
  );
};

export default AccessPendingPage;