import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";
import { Role, BranchLocation } from "@prisma/client";
import { normalizeLoginIdentifier } from "./login-id";

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email atau ID Login (No. WA)", type: "text", placeholder: "email@contoh.com atau 62812xxx" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const rawIdentifier = String(
          credentials?.email || (credentials as any)?.identifier || ""
        ).trim();

        console.log("LOGIN ATTEMPT:", rawIdentifier);

        if (!rawIdentifier || !credentials?.password) {
          throw new Error("Invalid credentials");
        }

        try {
          const normalizedLoginId = normalizeLoginIdentifier(rawIdentifier);

          // 1. Primary lookup by unique loginId (supports staff email, student WA, and sibling WA-2/-3)
          let user = normalizedLoginId
            ? await prisma.user.findUnique({
                where: { loginId: normalizedLoginId },
              })
            : null;

          // 2. Backward-compatible fallback for email logins (existing students whose loginId is their WA)
          if (!user && rawIdentifier.includes("@")) {
            const lowerEmail = rawIdentifier.toLowerCase();
            user = await prisma.user.findUnique({
              where: { loginId: lowerEmail },
            });

            if (!user) {
              const matchedByEmail = await prisma.user.findMany({
                where: {
                  email: {
                    equals: lowerEmail,
                    mode: "insensitive",
                  },
                },
              });

              if (matchedByEmail.length === 1) {
                user = matchedByEmail[0];
              } else if (matchedByEmail.length > 1) {
                throw new Error(
                  "Email ini digunakan lebih dari 1 akun siswa. Silakan login menggunakan ID Login (Nomor WA / WA-2)."
                );
              }
            }
          }

          if (!user) {
            console.error("🔥 AUTH ERROR: User not found for identifier:", rawIdentifier);
            throw new Error("Invalid credentials");
          }

          // Proper bcrypt comparison for hashed passwords
          const isValid = await bcrypt.compare(credentials.password, user.passwordHash);
          if (!isValid) {
            console.error("🔥 AUTH ERROR: Password mismatch for identifier:", rawIdentifier);
            throw new Error("Invalid credentials");
          }

          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            branch: user.branch,
          };
        } catch (error) {
          console.error("🔥 AUTH PRISMA ERROR:", error);
          throw error;
        }
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.branch = user.branch;
      }
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as Role;
        session.user.branch = token.branch as BranchLocation;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login", // Route to our custom login page
  },
  secret: process.env.NEXTAUTH_SECRET,
};
