// services.js
// This file contains all the logic for interacting with Firebase and the DeepSeek AI API.

// ----------------------------------------------------------------
// SECTION 1: IMPORTS & INITIALIZATION
// ----------------------------------------------------------------

// Import the functions you need from the Firebase SDKs
import { initializeApp } from "firebase/app";
import { 
    getAuth, 
    createUserWithEmailAndPassword, 
    signInWithEmailAndPassword, 
    signOut 
} from "firebase/auth";
import { 
    getFirestore, 
    doc, 
    setDoc, 
    getDoc, 
    collection, 
    addDoc, 
    updateDoc, 
    arrayUnion 
} from "firebase/firestore";

// ⚠️ IMPORTANT: Use your NEW, RESTRICTED API key here. Do not use the one you shared publicly.
const firebaseConfig = {
    apiKey: "AIzaSyA5K92H_wtT4NMQjglqQ0mv8V9qdmKd34c",
    authDomain: "talentsphereai-hackathon.firebaseapp.com",
    projectId: "talentsphereai-hackathon",
    storageBucket: "talentsphereai-hackathon.firebasestorage.app",
    messagingSenderId: "783733823421",
    appId: "1:783733823421:web:eef92d1d37fe06c8cd24d4",
    measurementId: "G-S2K4FX8ZKJ"
  };

// Your DeepSeek API Key
const DEEPSEEK_API_KEY = "sk-c8eaaf017fe44f228059e3ee7c6392f6";

// Initialize Firebase and export the services for use in other files
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);


// ----------------------------------------------------------------
// SECTION 2: AUTHENTICATION FUNCTIONS
// ----------------------------------------------------------------

/**
 * Creates a new user account and a corresponding user profile in Firestore.
 */
export const handleSignUp = async (email, password, userType) => {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    // Create a user profile document in the 'users' collection
    await setDoc(doc(db, "users", user.uid), {
        userId: user.uid,
        email: user.email,
        userType: userType,
        profile: { fullName: "", university: "", major: "", skills: "" } // Default empty profile
    });
    return user;
};

/**
 * Signs in an existing user.
 */
export const handleSignIn = async (email, password) => {
    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    return userCredential.user;
};

/**
 * Signs out the current user.
 */
export const handleLogout = () => {
    return signOut(auth);
};


// ----------------------------------------------------------------
// SECTION 3: FIRESTORE DATABASE FUNCTIONS
// ----------------------------------------------------------------

/**
 * Fetches the full profile data for a given user ID.
 */
export const getUserProfile = async (userId) => {
    const userDocRef = doc(db, "users", userId);
    const userDoc = await getDoc(userDocRef);
    if (userDoc.exists()) {
        return userDoc.data();
    } else {
        console.error("No such user profile!");
        return null;
    }
};

/**
 * Updates a student's profile information.
 */
export const saveUserProfile = (userId, profileData) => {
    const userRef = doc(db, "users", userId);
    // Use { merge: true } to only update the fields provided in profileData
    return setDoc(userRef, { profile: profileData }, { merge: true });
};

/**

 * Creates a new job posting in the 'jobs' collection.
 */
export const createJobPosting = (employerId, jobData) => {
    return addDoc(collection(db, "jobs"), {
        employerId: employerId,
        companyName: jobData.companyName,
        jobTitle: jobData.jobTitle,
        description: jobData.description,
        requiredSkills: jobData.requiredSkills,
        applicants: [] // Starts with an empty array of applicants
    });
};

/**
 * Adds a student's user ID to a job's list of applicants.
 */
export const applyToJob = (jobId, userId) => {
    const jobRef = doc(db, "jobs", jobId);
    // arrayUnion prevents duplicate entries and adds the userId to the 'applicants' array
    return updateDoc(jobRef, {
        applicants: arrayUnion(userId)
    });
};

/**
 * Fetches the profiles of all students who applied to a specific job.
 */
export const fetchApplicantsForJob = async (jobData) => {
    if (!jobData.applicants || jobData.applicants.length === 0) {
        return []; // Return an empty array if there are no applicants
    }
    
    const applicantPromises = jobData.applicants.map(uid => getDoc(doc(db, "users", uid)));
    const applicantDocs = await Promise.all(applicantPromises);
    
    // Filter out any profiles that might not exist and format the data
    const applicants = applicantDocs
        .filter(doc => doc.exists())
        .map(doc => ({ userId: doc.id, ...doc.data() }));
        
    return applicants;
};


// ----------------------------------------------------------------
// SECTION 4: AI API FUNCTION (DEEPSEEK)
// ----------------------------------------------------------------

/**
 * Ranks a list of candidates for a job using the DeepSeek AI.
 */
export const rankCandidatesWithAI = async (job, applicants) => {
    const jobDescription = `Title: ${job.jobTitle}. Description: ${job.description}. Required Skills: ${job.requiredSkills}`;
    const candidateProfiles = applicants.map(app => ({
        userId: app.userId,
        skills: app.profile.skills,
        major: app.profile.major
    }));

    const systemPrompt = `You are an expert HR recruitment assistant. Your task is to rank candidates based on a job description. You must respond with ONLY a valid JSON object. The JSON object should have a single key "ranking" which is an array of objects. Each object in the array must have three keys: 'userId' (string), 'score' (an integer from 1 to 100), and 'reasoning' (a short sentence).`;

    const userPrompt = `Job: ${JSON.stringify(jobDescription)}\nCandidates: ${JSON.stringify(candidateProfiles)}`;

    try {
        const response = await fetch('https://api.deepseek.com/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
            },
            body: JSON.stringify({
                model: "deepseek-chat",
                messages: [
                    { "role": "system", "content": systemPrompt },
                    { "role": "user", "content": userPrompt }
                ],
                response_format: { "type": "json_object" }
            })
        });

        if (!response.ok) {
            throw new Error(`API call failed with status: ${response.status}`);
        }

        const data = await response.json();
        const jsonContent = data.choices[0].message.content;
        const parsedResult = JSON.parse(jsonContent);
        
        return parsedResult.ranking; // Return the array of ranked candidates

    } catch (error) {
        console.error("Error with DeepSeek AI ranking:", error);
        return null; // Return null on error so the app can handle it
    }
};