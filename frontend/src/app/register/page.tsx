"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  User,
  Utensils,
} from "lucide-react";

import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from "@/components/ui";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api-client";
import { authService } from "@/services/auth-service";

interface FormErrors {
  registration_number?: string;
  name?: string;
  email?: string;
  department?: string;
  year_of_study?: string;
  password?: string;
  confirm_password?: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { isAuthenticated, status } = useAuth();

  const [registrationNumber, setRegistrationNumber] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [department, setDepartment] = useState("");
  const [yearOfStudy, setYearOfStudy] = useState("1");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (status === "authenticated" && isAuthenticated) {
      router.replace("/");
    }
  }, [status, isAuthenticated, router]);

  function validate(): boolean {
    const errors: FormErrors = {};
    if (registrationNumber.trim().length < 3) {
      errors.registration_number =
        "Registration number must be at least 3 characters.";
    }
    if (name.trim().length < 2) {
      errors.name = "Full name must be at least 2 characters.";
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      errors.email = "Enter a valid college email address.";
    }
    if (department.trim().length < 2) {
      errors.department = "Department must be at least 2 characters.";
    }
    const yearNum = Number(yearOfStudy);
    if (!Number.isInteger(yearNum) || yearNum < 1 || yearNum > 6) {
      errors.year_of_study = "Year of study must be between 1 and 6.";
    }
    if (password.length < 8) {
      errors.password = "Password must be at least 8 characters.";
    }
    if (confirmPassword !== password) {
      errors.confirm_password = "Passwords do not match.";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    setSuccessMessage(null);
    if (!validate()) return;

    setSubmitting(true);
    try {
      await authService.registerStudent({
        registration_number: registrationNumber.trim().toUpperCase(),
        name: name.trim(),
        email: email.trim().toLowerCase(),
        department: department.trim(),
        year_of_study: Number(yearOfStudy),
        password,
      });
      setSuccessMessage(
        "Account created successfully! Redirecting to sign in..."
      );
      setTimeout(() => {
        router.push("/login");
      }, 1200);
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.detail);
      } else {
        setServerError("Registration failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white shadow-sm">
            <Utensils className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground">
            Create Student Account
          </h1>
          <p className="mt-1 text-sm text-stone-500">
            Join Swiggy Campus Food Wallet with your university details
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Student Registration</CardTitle>
            <CardDescription>
              All fields match your campus academic profile.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {serverError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
                >
                  {serverError}
                </div>
              )}
              {successMessage && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
                >
                  <BadgeCheck className="h-4 w-4 shrink-0" />
                  <span>{successMessage}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Full Name"
                  name="name"
                  placeholder="Ananya Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  error={fieldErrors.name}
                  leftIcon={<User className="h-4 w-4" />}
                  required
                />
                <Input
                  label="Registration Number"
                  name="registration_number"
                  placeholder="24CS1001"
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  error={fieldErrors.registration_number}
                  leftIcon={<IdCard className="h-4 w-4" />}
                  required
                />
              </div>

              <Input
                label="College Email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="ananya@campus.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                error={fieldErrors.email}
                leftIcon={<Mail className="h-4 w-4" />}
                required
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input
                  label="Department"
                  name="department"
                  placeholder="Computer Science"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  error={fieldErrors.department}
                  leftIcon={<Building2 className="h-4 w-4" />}
                  required
                />
                <div className="flex flex-col gap-1.5 w-full">
                  <label
                    htmlFor="year_of_study"
                    className="text-sm font-medium text-stone-800"
                  >
                    Year of Study
                  </label>
                  <div className="relative flex items-center">
                    <GraduationCap
                      className="absolute left-3 h-4 w-4 text-stone-400 pointer-events-none"
                      aria-hidden="true"
                    />
                    <select
                      id="year_of_study"
                      name="year_of_study"
                      value={yearOfStudy}
                      onChange={(e) => setYearOfStudy(e.target.value)}
                      className="w-full h-10 rounded-xl border border-border bg-surface pl-10 pr-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
                    >
                      {[1, 2, 3, 4, 5, 6].map((year) => (
                        <option key={year} value={year}>
                          Year {year}
                        </option>
                      ))}
                    </select>
                  </div>
                  {fieldErrors.year_of_study && (
                    <p className="text-xs text-red-600" role="alert">
                      {fieldErrors.year_of_study}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="relative">
                  <Input
                    label="Password"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete="new-password"
                    placeholder="Min. 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    error={fieldErrors.password}
                    leftIcon={<Lock className="h-4 w-4" />}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-[34px] text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>

                <Input
                  label="Confirm Password"
                  type={showPassword ? "text" : "password"}
                  name="confirm_password"
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={fieldErrors.confirm_password}
                  leftIcon={<Lock className="h-4 w-4" />}
                  required
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                isLoading={submitting}
                className="w-full"
              >
                Create Account
              </Button>
            </form>

            <p className="mt-5 text-center text-sm text-stone-600">
              Already have an account?{" "}
              <Link
                href="/login"
                className="font-semibold text-brand hover:text-brand-hover"
              >
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
