import React, { useState, useEffect, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, signInWithCustomToken, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, setDoc, deleteDoc, onSnapshot, collection, query, addDoc } from 'firebase/firestore';

// --- CONFIGURACIÓN E INICIALIZACIÓN DE FIREBASE ---
// Variables globales proporcionadas por el entorno de Canvas.
const appId = typeof __app_id !== 'undefined' ? __app_id : 'default-app-id';
const firebaseConfig = typeof __firebase_config !== 'undefined' ? JSON.parse(__firebase_config) : {};
const initialAuthToken = typeof __initial_auth_token !== 'undefined' ? __initialAuthToken : null;

// Variables globales para instancias de Firebase
let app, db, auth;

// MOCK DATA ampliado para inicializar el catálogo (8 películas profesionales)
const MOCK_MOVIES = [
  { title: "Interestelar", year: 2014, director: "Christopher Nolan", genre: "Ciencia Ficción, Drama", synopsis: "Un grupo de exploradores viaja a través de un agujero de gusano en el espacio en un intento por asegurar la supervivencia de la humanidad.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Interestelar", id: "interstellar-001" },
  { title: "Parásitos", year: 2019, director: "Bong Joon-ho", genre: "Comedia negra, Thriller", synopsis: "Una familia pobre se infiltra en la casa de una familia rica en un plan meticuloso que desencadena una serie de eventos inesperados.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Parasitos", id: "parasitos-002" },
  { title: "El Viaje de Chihiro", year: 2001, director: "Hayao Miyazaki", genre: "Animación, Fantasía", synopsis: "Una niña de diez años se muda a un nuevo barrio y de camino a su nueva casa, su padre toma un atajo a través de un túnel que lleva a un mundo de espíritus.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Chihiro", id: "chihiro-003" },
  { title: "Blade Runner 2049", year: 2017, director: "Denis Villeneuve", genre: "Ciencia Ficción, Neo-noir", synopsis: "Un nuevo Blade Runner, el oficial K, descubre un secreto enterrado que podría sumir en el caos lo que queda de la sociedad.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Blade+Runner+2049", id: "br2049-004" },
  { title: "Pulp Fiction", year: 1994, director: "Quentin Tarantino", genre: "Crimen, Drama", synopsis: "Las vidas de dos asesinos a sueldo, un boxeador, la esposa de un gánster y dos ladrones de poca monta se entrelazan en cuatro historias de violencia y redención.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Pulp+Fiction", id: "pulpfiction-005" },
  { title: "Whiplash", year: 2014, director: "Damien Chazelle", genre: "Drama, Música", synopsis: "Un joven y ambicioso baterista de jazz es empujado hasta sus límites por un instructor abusivo en una de las escuelas de música más importantes del país.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Whiplash", id: "whiplash-006" },
  { title: "Mad Max: Furia en el Camino", year: 2015, director: "George Miller", genre: "Acción, Ciencia Ficción", synopsis: "En un futuro post-apocalíptico, una mujer se rebela contra un tirano con la ayuda de un prisionero y un grupo de esposas.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Mad+Max", id: "madmax-007" },
  { title: "Origen", year: 2010, director: "Christopher Nolan", genre: "Ciencia Ficción, Acción", synopsis: "Un ladrón que roba secretos corporativos a través de la tecnología de compartir sueños tiene una última misión: plantar una idea en la mente de un CEO.", imageUrl: "https://placehold.co/150x225/2563EB/ffffff?text=Origen", id: "origen-008" },
];

// UID del administrador (el primer usuario que se autentica en la sesión)
let ADMIN_UID = null;

const ConfirmationModal = ({ isOpen, title, onConfirm, onCancel }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 p-6 rounded-xl shadow-2xl border border-red-500 max-w-sm w-full transition-transform transform scale-100">
        <h3 className="text-xl font-bold text-red-500 mb-4">Confirmar Eliminación</h3>
        <p className="text-gray-700 dark:text-gray-300 mb-6">
          ¿Estás seguro de que deseas eliminar la película: **{title}**? Esta acción no se puede deshacer.
        </p>
        <div className="flex justify-end space-x-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 bg-gray-300 text-gray-800 rounded-lg hover:bg-gray-400 transition"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 bg-red-600 text-white font-semibold rounded-lg hover:bg-red-700 transition shadow-lg"
          >
            Sí, Eliminar
          </button>
        </div>
      </div>
    </div>
  );
};

const MovieCatalog = () => {
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [movies, setMovies] = useState([]);
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [view, setView] = useState('home'); // home | catalog | details | admin
  const [message, setMessage] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [movieToDelete, setMovieToDelete] = useState(null);

  // Determines if the current user has admin permissions
  const isAdmin = currentUser && currentUser.uid === ADMIN_UID;
  const userId = currentUser?.uid || 'guest';

  // Colección de Firestore con la ruta corregida
  const getMovieCollectionRef = useCallback(() => {
    if (!db) return null;
    // RUTA CORREGIDA: artifacts/{appId}/public/data/movies
    return collection(db, `artifacts/${appId}/public/data/movies`);
  }, []);

  // Firebase initialization and authentication
  useEffect(() => {
    try {
      if (Object.keys(firebaseConfig).length > 0 && !app) {
        app = initializeApp(firebaseConfig);
        db = getFirestore(app);
        auth = getAuth(app);
      }
    } catch (e) {
      console.error("Error initializing Firebase:", e);
      setMessage("Error: Could not connect to the database.");
      return;
    }

    if (auth) {
      const unsubscribe = onAuthStateChanged(auth, async (user) => {
        if (user) {
          setCurrentUser(user);
          if (!ADMIN_UID) {
            ADMIN_UID = user.uid;
          }
        } else {
          try {
            if (initialAuthToken) {
              const userCredential = await signInWithCustomToken(auth, initialAuthToken);
              setCurrentUser(userCredential.user);
              if (!ADMIN_UID) {
                 ADMIN_UID = userCredential.user.uid;
              }
            } else {
              const userCredential = await signInAnonymously(auth);
              setCurrentUser(userCredential.user);
            }
          } catch (e) {
            console.error("Authentication error:", e);
            setMessage("Error: Could not log in.");
          }
        }
        setIsAuthReady(true);
        setIsLoading(false);
      });
      return () => unsubscribe();
    } else {
      setIsLoading(false);
      setIsAuthReady(true);
    }
  }, []);

  // Real-time subscription to the movie catalog
  useEffect(() => {
    if (!isAuthReady || !db) return;

    const moviesRef = getMovieCollectionRef();
    if (!moviesRef) return;

    const q = query(moviesRef);

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      const fetchedMovies = [];
      snapshot.forEach((doc) => {
        fetchedMovies.push({ id: doc.id, ...doc.data() });
      });
      setMovies(fetchedMovies);

      // Initialize with mock data if the catalog is empty
      if (fetchedMovies.length === 0) {
        console.log("Empty catalog. Initializing with mock data...");
        MOCK_MOVIES.forEach(async (movie) => {
          try {
            const docRef = doc(moviesRef, movie.id);
            await setDoc(docRef, movie);
          } catch (e) {
            console.error("Error adding mock movie:", e);
          }
        });
      }
    }, (error) => {
      console.error("Error listening to Firestore changes:", error);
      setMessage("Error: Failed to load the catalog in real-time.");
    });

    return () => unsubscribe();
  }, [isAuthReady, getMovieCollectionRef]);

  // --- NAVIGATION AND HANDLERS ---
  const navigateTo = (newView) => {
    setView(newView);
    setMessage('');
    if (newView !== 'details') {
      setSelectedMovie(null);
    }
  };

  const handleSelectMovie = (movie) => {
    setSelectedMovie(movie);
    navigateTo('details');
  };

  // --- ADMIN FUNCTIONS (CRUD) ---

  const handleAddOrUpdateMovie = async (movieData) => {
    if (!isAdmin) {
      setMessage("Permission denied: Only the administrator can modify the catalog.");
      return;
    }
    const moviesRef = getMovieCollectionRef();
    if (!moviesRef) return;

    try {
      if (movieData.id) {
        const movieDocRef = doc(moviesRef, movieData.id);
        await setDoc(movieDocRef, movieData, { merge: true });
        setMessage(`Movie "${movieData.title}" updated successfully.`);
      } else {
        const newMovie = { ...movieData, id: undefined };
        await addDoc(moviesRef, newMovie);
        setMessage(`Movie "${movieData.title}" added successfully.`);
      }
      navigateTo('catalog');
    } catch (e) {
      console.error("Error saving movie:", e);
      setMessage(`Error saving movie: ${e.message}`);
    }
  };

  const startDeleteConfirmation = (movie) => {
    setMovieToDelete(movie);
    setIsModalOpen(true);
  };

  const confirmDeleteMovie = async () => {
    if (!movieToDelete || !isAdmin) return;

    const { id: movieId, title: movieTitle } = movieToDelete;
    const moviesRef = getMovieCollectionRef();
    if (!moviesRef) return;

    setIsModalOpen(false);

    try {
      const movieDocRef = doc(moviesRef, movieId);
      await deleteDoc(movieDocRef);
      setMessage(`Movie "${movieTitle}" deleted successfully.`);
      setMovieToDelete(null);
      navigateTo('admin');
    } catch (e) {
      console.error("Error deleting movie:", e);
      setMessage(`Error deleting movie: ${e.message}`);
    }
  };

  const cancelDelete = () => {
    setIsModalOpen(false);
    setMovieToDelete(null);
  };

  // --- UI COMPONENTS ---

  const NavHeader = () => (
    <header className="bg-gray-800 shadow-lg p-4 sticky top-0 z-10 border-b-4 border-indigo-600">
      <div className="max-w-7xl mx-auto flex justify-between items-center flex-wrap">
        <h1
          className="text-3xl font-extrabold text-indigo-400 cursor-pointer transition transform hover:scale-[1.03]"
          onClick={() => navigateTo('home')}
        >
          <span className="text-white">Cine</span>Catalogo
        </h1>
        <nav className="flex space-x-4 mt-2 sm:mt-0 items-center">
          <button
            onClick={() => navigateTo('catalog')}
            className="px-4 py-2 bg-indigo-600 text-white font-medium rounded-full shadow-lg hover:bg-indigo-500 transition duration-300 transform hover:translate-y-[-2px]"
          >
            Catálogo de Películas
          </button>
          {isAdmin && (
            <button
              onClick={() => navigateTo('admin')}
              className="px-4 py-2 bg-amber-400 text-gray-900 font-medium rounded-full shadow-lg hover:bg-amber-300 transition duration-300 transform hover:translate-y-[-2px]"
            >
              Administración 🔑
            </button>
          )}
          <div className="flex items-center text-sm text-gray-400 ml-4">
            Usuario: <span className="ml-1 font-mono text-xs truncate max-w-[100px] sm:max-w-none">{userId}</span>
          </div>
        </nav>
      </div>
    </header>
  );

  const HomeWelcome = () => (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-80px)] p-6 bg-gray-900 text-white">
      <div className="bg-gray-800 p-12 rounded-2xl shadow-[0_0_40px_rgba(99,102,241,0.5)] max-w-lg w-full text-center border-t-8 border-indigo-600">
        <h2 className="text-5xl font-extrabold mb-4 text-indigo-400">Bienvenido</h2>
        <p className="text-gray-300 mb-8 text-lg">
          Tu plataforma profesional para explorar y gestionar el catálogo cinematográfico.
        </p>
        <div className="space-y-4">
            <button
              onClick={() => navigateTo('catalog')}
              className="w-full py-3 bg-indigo-600 text-white font-semibold rounded-lg shadow-xl hover:bg-indigo-500 transition duration-300 transform hover:scale-[1.02]"
            >
              Ingresar (Ver Catálogo)
            </button>
            <button
              onClick={() => navigateTo('catalog')}
              className="w-full py-3 bg-green-600 text-white font-semibold rounded-lg shadow-xl hover:bg-green-500 transition duration-300 transform hover:scale-[1.02]"
            >
              Registrarse como nuevo usuario
            </button>
        </div>
        <p className="text-xs text-gray-500 mt-6">
            *La autenticación es automática. Al ingresar, se mostrará el catálogo.
        </p>
      </div>
    </div>
  );

  const CatalogScreen = () => (
    <div className="p-6 max-w-7xl mx-auto">
      <h2 className="text-4xl font-extrabold text-white mb-8 border-b-2 border-indigo-600 pb-2">Catálogo de Películas ({movies.length})</h2>
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
        {movies.length > 0 ? (
          movies.map((movie) => (
            <div
              key={movie.id}
              className="bg-gray-800 rounded-xl shadow-2xl overflow-hidden cursor-pointer group hover:shadow-indigo-500/50 transition transform hover:scale-[1.05] duration-300 border border-gray-700"
              onClick={() => handleSelectMovie(movie)}
            >
              <div className="relative overflow-hidden">
                <img
                  src={movie.imageUrl}
                  alt={`Poster de ${movie.title}`}
                  className="w-full h-64 object-cover object-center group-hover:opacity-80 transition duration-500"
                  onError={(e) => { e.target.onerror = null; e.target.src = "https://placehold.co/150x225/374151/ffffff?text=Sin+Imagen"; }}
                />
              </div>
              <div className="p-4 text-center">
                <h3 className="text-lg font-bold text-indigo-400 truncate">{movie.title}</h3>
                <p className="text-sm text-gray-400 mt-1">{movie.year} | {movie.genre.split(',')[0]}</p>
              </div>
            </div>
          ))
        ) : (
          <p className="col-span-full text-gray-400 text-center py-10">No hay películas en el catálogo.</p>
        )}
      </div>
    </div>
  );

  const MovieDetailsScreen = () => {
    if (!selectedMovie) return <p className="p-6 text-white">Cargando detalles...</p>;

    const m = selectedMovie;

    return (
      <div className="p-6 max-w-6xl mx-auto bg-gray-800 rounded-2xl shadow-3xl my-8 border border-indigo-700">
        <button
          onClick={() => navigateTo('catalog')}
          className="mb-6 text-indigo-400 hover:text-indigo-300 transition duration-200 flex items-center font-medium"
        >
          &larr; Volver al Catálogo
        </button>

        <div className="flex flex-col md:flex-row gap-8">
          <div className="md:w-1/3 flex-shrink-0">
            <img
              src={m.imageUrl}
              alt={`Poster de ${m.title}`}
              className="w-full h-auto object-cover rounded-xl shadow-2xl border-4 border-indigo-600"
              onError={(e) => { e.target.onerror = null; e.target.src = "https://placehold.co/400x600/374151/ffffff?text=Sin+Imagen"; }}
            />
          </div>
          <div className="md:w-2/3 text-white">
            <h2 className="text-5xl font-extrabold text-indigo-400 mb-2 leading-tight">{m.title}</h2>
            <p className="text-2xl font-light text-gray-300 mb-6">{m.year}</p>

            <div className="grid grid-cols-2 gap-y-4 mb-8 pb-4 border-b border-gray-700 text-lg">
              <p>
                <span className="font-semibold text-indigo-300">Director:</span> <span className="text-gray-200">{m.director}</span>
              </p>
              <p>
                <span className="font-semibold text-indigo-300">Género:</span> <span className="text-gray-200">{m.genre}</span>
              </p>
            </div>

            <h3 className="text-3xl font-bold text-white mb-3">Sinopsis</h3>
            <p className="text-gray-300 leading-relaxed text-base">{m.synopsis}</p>

            {isAdmin && (
              <div className="mt-8 pt-6 border-t border-gray-700">
                <button
                  onClick={() => navigateTo('admin')}
                  className="px-6 py-2 bg-amber-400 text-gray-900 font-semibold rounded-full shadow-lg hover:bg-amber-300 transition duration-200"
                >
                  Editar en Administración
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const AdminScreen = () => {
    const [formState, setFormState] = useState({
      id: '',
      title: '',
      year: '',
      director: '',
      genre: '',
      synopsis: '',
      imageUrl: '',
    });

    const [isEditing, setIsEditing] = useState(false);
    const [editMessage, setEditMessage] = useState('');

    const resetForm = () => {
      setFormState({ id: '', title: '', year: '', director: '', genre: '', synopsis: '', imageUrl: '' });
      setIsEditing(false);
      setEditMessage('');
    };

    const handleFormChange = (e) => {
      setFormState({ ...formState, [e.target.name]: e.target.value });
    };

    const handleSubmit = (e) => {
      e.preventDefault();
      if (!formState.title || !formState.director || !formState.year) {
        setEditMessage('Error: Los campos Título, Año y Director son obligatorios.');
        return;
      }
      handleAddOrUpdateMovie(formState);
      resetForm();
    };

    const handleEditClick = (movie) => {
      setFormState(movie);
      setIsEditing(true);
      setEditMessage('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const AdminMovieForm = () => (
      <div className="bg-gray-800 p-8 rounded-2xl shadow-xl border border-indigo-700 mb-8">
        <h3 className="text-3xl font-bold text-indigo-400 mb-6">{isEditing ? 'Editar Película Existente' : 'Dar de Alta Nueva Película'}</h3>
        <p className="text-sm text-red-400 mb-4">{editMessage}</p>
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <input
            type="text"
            name="title"
            placeholder="Título (Obligatorio)"
            value={formState.title}
            onChange={handleFormChange}
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white col-span-1 md:col-span-2 focus:ring-indigo-500 focus:border-indigo-500"
            required
          />
          <input
            type="number"
            name="year"
            placeholder="Año (Obligatorio)"
            value={formState.year}
            onChange={handleFormChange}
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-indigo-500 focus:border-indigo-500"
            required
          />
          <input
            type="text"
            name="director"
            placeholder="Director (Obligatorio)"
            value={formState.director}
            onChange={handleFormChange}
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-indigo-500 focus:border-indigo-500"
            required
          />
          <input
            type="text"
            name="genre"
            placeholder="Género"
            value={formState.genre}
            onChange={handleFormChange}
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-indigo-500 focus:border-indigo-500"
          />
          <input
            type="url"
            name="imageUrl"
            placeholder="URL de Imagen (e.g., https://placehold.co/400x600)"
            value={formState.imageUrl}
            onChange={handleFormChange}
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white focus:ring-indigo-500 focus:border-indigo-500"
          />
          <textarea
            name="synopsis"
            placeholder="Sinopsis"
            value={formState.synopsis}
            onChange={handleFormChange}
            rows="4"
            className="p-3 bg-gray-700 border border-gray-600 rounded-lg text-white col-span-1 md:col-span-2 resize-none focus:ring-indigo-500 focus:border-indigo-500"
          />
          <div className="col-span-1 md:col-span-2 flex space-x-4 pt-4">
            <button
              type="submit"
              className={`flex-1 py-3 font-semibold rounded-lg shadow-lg transition duration-200 transform hover:scale-[1.01] ${isEditing ? 'bg-indigo-600 hover:bg-indigo-500' : 'bg-green-600 hover:bg-green-500'} text-white`}
            >
              {isEditing ? 'Guardar Cambios' : 'Dar de Alta Película'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={resetForm}
                className="py-3 px-6 bg-red-500 text-white font-semibold rounded-lg shadow-lg hover:bg-red-400 transition duration-200 transform hover:scale-[1.01]"
              >
                Cancelar Edición
              </button>
            )}
          </div>
        </form>
      </div>
    );

    const MovieListForAdmin = () => (
      <div className="bg-gray-800 p-8 rounded-2xl shadow-xl border border-gray-700">
        <h3 className="text-3xl font-bold text-white mb-6 border-b border-gray-700 pb-2">Gestión de Películas</h3>
        <ul className="space-y-3">
          {movies.map((movie) => (
            <li
              key={movie.id}
              className="flex flex-col sm:flex-row justify-between items-start sm:items-center p-4 bg-gray-700 rounded-lg shadow-md hover:bg-gray-700/70 transition duration-150 border-l-4 border-amber-400"
            >
              <span className="text-indigo-300 font-medium truncate flex-1 pr-4">{movie.title} ({movie.year})</span>
              <div className="flex space-x-2 mt-2 sm:mt-0 flex-shrink-0">
                <button
                  onClick={() => handleEditClick(movie)}
                  className="px-3 py-1 bg-amber-400 text-gray-900 text-sm font-semibold rounded-full hover:bg-amber-300 transition shadow-md"
                >
                  Editar
                </button>
                <button
                  onClick={() => startDeleteConfirmation(movie)}
                  className="px-3 py-1 bg-red-600 text-white text-sm font-semibold rounded-full hover:bg-red-500 transition shadow-md"
                >
                  Baja
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );

    if (!isAdmin) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[calc(100vh-80px)] p-6 text-white">
          <div className="bg-red-900/50 border border-red-700 p-10 rounded-2xl shadow-2xl max-w-md w-full text-center">
            <h2 className="text-3xl font-bold mb-4 text-red-400">Acceso Denegado</h2>
            <p className="text-gray-300 mb-6 text-lg">
              Esta sección es exclusiva para la administración. Por favor, vuelve al catálogo.
            </p>
            <button
              onClick={() => navigateTo('catalog')}
              className="py-3 px-8 bg-indigo-600 text-white font-semibold rounded-lg shadow-xl hover:bg-indigo-700 transition"
            >
              Volver al Catálogo
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="p-6 max-w-7xl mx-auto text-white">
        <h2 className="text-4xl font-extrabold text-amber-400 mb-8 border-b-2 border-amber-400 pb-2">Panel de Administración de Contenido</h2>
        <AdminMovieForm />
        <MovieListForAdmin />
      </div>
    );
  };

  // --- MAIN RENDER ---
  if (isLoading || !isAuthReady) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-900 text-white text-xl">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-400 mr-3"></div>
        Cargando autenticación y base de datos...
      </div>
    );
  }

  // Selección de la vista actual
  let content;
  switch (view) {
    case 'catalog':
      content = <CatalogScreen />;
      break;
    case 'details':
      content = <MovieDetailsScreen />;
      break;
    case 'admin':
      content = <AdminScreen />;
      break;
    case 'home':
    default:
      content = <HomeWelcome />;
  }

  // Se corrige el error de "Objects are not valid as a React child" asegurando que el componente App devuelva un único elemento principal.
  return (
    <div className="min-h-screen bg-gray-900 font-sans">
      <NavHeader />
      {message && (
        <div className="p-3 bg-indigo-700 text-white text-center font-medium shadow-md">
          {message}
        </div>
      )}
      <main className="pb-10">
        {content}
      </main>
      <footer className="p-4 text-center text-gray-500 text-sm bg-gray-800 border-t border-gray-700">
          Aplicación desarrollada con React y Firestore | ID de Usuario: {userId}
      </footer>
      {/* Global confirmation modal */}
      {movieToDelete && (
        <ConfirmationModal
          isOpen={isModalOpen}
          title={movieToDelete.title}
          onConfirm={confirmDeleteMovie}
          onCancel={cancelDelete}
        />
      )}
    </div>
  );
};

export default MovieCatalog;