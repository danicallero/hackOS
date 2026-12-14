// Background tasks must be defined before Expo Router boots, so they live in
// the entry file's module scope: Live Activities (#966) and the periodic
// schedule refresh (H23).
import "./lib/live-activities/background-task";
import "./lib/schedule-background-task";
import "expo-router/entry";
