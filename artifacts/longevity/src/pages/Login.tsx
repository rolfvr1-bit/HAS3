import { useAuth } from "@workspace/replit-auth-web";
import { Button } from "@/components/ui/button";
import { Heart } from "lucide-react";

export default function Login() {
  const { login } = useAuth();

  return (
    <div className="flex min-h-screen w-full bg-background">
      <div className="flex flex-1 flex-col items-center justify-center p-8 lg:p-24 relative z-10 bg-background/95 backdrop-blur-sm lg:w-1/2 lg:flex-none lg:bg-background lg:backdrop-blur-none">
        <div className="mx-auto flex w-full max-w-[400px] flex-col justify-center space-y-8">
          <div className="flex flex-col space-y-2 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <Heart className="h-6 w-6" />
            </div>
            <h1 className="font-serif text-3xl font-medium tracking-tight text-foreground">
              Longevity Analyst
            </h1>
            <p className="text-sm text-muted-foreground">
              Clinical-grade preventative health tracking and analysis.
            </p>
          </div>
          
          <div className="flex flex-col gap-4">
            <Button 
              size="lg" 
              className="w-full bg-primary text-primary-foreground hover:bg-primary/90 text-md h-12"
              onClick={() => login()}
            >
              Sign In to Continue
            </Button>
            <p className="text-center text-xs text-muted-foreground px-8">
              By continuing, you acknowledge this is a clinical decision-support tool and not a substitute for medical advice.
            </p>
          </div>
        </div>
      </div>
      <div className="hidden lg:block relative w-1/2 flex-1">
        <div className="absolute inset-0 bg-primary/5 z-0" />
        <img 
          src="/login-bg.png" 
          alt="Clinical Waiting Area" 
          className="absolute inset-0 h-full w-full object-cover opacity-90 mix-blend-multiply"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-background to-transparent w-32 z-10" />
      </div>
    </div>
  );
}
